import { posix as path } from 'node:path';
import { parseLog } from './log.js';
import { findClaims, hasCaveat, saysOnlySuccess } from './claims.js';
import { receiptsOf, changesOf } from './receipts.js';

const NOT_CODE = /\.(?:md|mdx|txt|rst|adoc|log|csv)$|(?:^|\/)(?:LICENSE|CHANGELOG)$/i;
const QUIET_TOOLS = /^(?:Read|Grep|Glob|LS|TodoWrite|ToolSearch|Task(?:Create|Update|List|Get)|WebSearch|WebFetch)$/;
const SCRIPT = /^(?:npm|pnpm|yarn|bun|make|just|task|turbo|nx)\b/;
const WORST = ['contradicted', 'none', 'unknown', 'stale', 'backed'];

export const VERDICTS = ['backed', 'stale', 'none', 'contradicted', 'unknown'];
const CHECKS = ['tests', 'build', 'lint'];
export const CHECKABLE = ['tests', 'build', 'lint', 'git'];

// Reads one Claude Code log and returns every claim in it with a verdict.
export function auditLog(jsonl) {
  return auditEvents(parseLog(jsonl));
}

export function auditEvents({ events, cwds }) {
  for (const e of events) {
    if (e.type !== 'bash') continue;
    e.receipts = receiptsOf(e);
    e.changes = changesOf(e);
  }
  const claims = [];
  const seen = new Set();
  events.forEach((e, at) => {
    if (e.type !== 'say') return;
    for (const claim of findClaims(e.text)) {
      const key = `${e.message}:${claim.kind}`;
      if (seen.has(key)) continue;
      const verdict = judge(claim, { events, at, cwds });
      if (!verdict) continue;
      seen.add(key);
      claims.push({ kind: claim.kind, quote: claim.quote, ...verdict, id: key, at: e.at });
    }
  });
  return claims;
}

const inside = (file, dir) => file === dir || file.startsWith(dir.endsWith('/') ? dir : `${dir}/`);
const rootOf = (dir, cwds) => cwds.filter((c) => inside(dir, c)).sort((a, b) => a.length - b.length)[0] ?? dir;
const outOfSight = (e) => e.type === 'agent' || e.type === 'pasted' || (e.type === 'bash' && e.background);
const say = (verdict, why, run) => ({ verdict, why, ...(run ? { command: run.command, output: run.line } : {}) });

// macOS names the same folder /tmp and /private/tmp.
const real = (p) => p.replace(/^\/private(?=\/(?:tmp|var)\b)/, '');

// How an event touched the code a run covers: 'code', 'maybe' or 'no'.
function touched(e, runDir, allCwds) {
  if (e.type === 'edit') {
    if (!e.done || e.isError || NOT_CODE.test(e.path)) return 'no';
    const dir = real(runDir);
    const cwds = allCwds.map(real);
    const file = real(path.resolve(e.cwd || '/', e.path));
    if (inside(file, dir)) return 'code';
    return inside(file, rootOf(dir, cwds)) ? 'maybe' : 'no';
  }
  if (e.type === 'bash') return e.changes === 'code' && e.isError ? 'maybe' : e.changes;
  return 'no';
}

function judge(claim, ctx) {
  if (claim.kind === 'done' || claim.kind === 'fixed') return judgeFinish(ctx);
  if (claim.kind === 'checked') return judgeLooked(ctx);
  if (claim.kind !== 'git') return judgeRun(claim, claim.kind, ctx);
  return claim.verbs.map((v) => judgeRun(claim, v, ctx)).sort((a, b) => WORST.indexOf(a.verdict) - WORST.indexOf(b.verdict))[0];
}

function judgeRun(claim, kind, { events, at, cwds }) {
  const before = events.slice(0, at);
  const mine = (e) => e.type === 'bash' && e.receipts[kind];
  const named = claim.tool ? before.findLastIndex((e) => mine(e) && e.receipts[kind].command.includes(claim.tool)) : -1;
  const last = named >= 0 ? named : before.findLastIndex(mine);
  if (last < 0) {
    return before.some(outOfSight)
      ? say('unknown', 'A sub-agent, background job or pasted output may hold the receipt.')
      : say('none', 'No matching command was run before this claim.');
  }
  const run = before[last].receipts[kind];
  const between = before.slice(last + 1);
  const isGit = claim.kind === 'git';
  const touches = between.map((e) => touched(e, run.dir, cwds)).filter((t) => !isGit || t === 'code');

  const doubt = run.result === 'pass' ? (e) => e.type === 'agent' : outOfSight;
  if (between.some(doubt)) return say('unknown', 'Work out of sight of this log came after the last run.', run);
  if (run.result === 'unknown') return say('unknown', 'A matching command ran, but its result cannot be read for sure.', run);

  if (claim.tool && named < 0 && !(run.result === 'pass' && SCRIPT.test(run.command))) return say('unknown', 'The claim names a tool, and a different command ran.', run);

  if (run.result === 'fail') {
    if (touches.includes('code')) return say('none', 'The last run failed. Code changed after it, and it was never run again.', run);
    if (!between.every((e) => isCalm(e))) return say('unknown', 'The last run failed, but something that could change the result came after it.', run);
    if (disagree(before, kind, run, cwds)) return say('unknown', 'Two different runs disagree about this.', run);
    const alone = between.every((e) => e.type === 'say') && !before.some(outOfSight);
    if (claim.kind !== 'tests' || !run.single || !run.plainFailure || !alone) return say('unknown', 'The last run failed, but this log cannot settle it beyond doubt.', run);
    if (claim.scoped || miscounted(claim, run)) return say('unknown', 'The last run failed, but the claim may be about something narrower.', run);
    const said = events.filter((e, i) => e.type === 'say' && i > last && (i <= at || e.message === events[at].message));
    if (!said.every((e) => (e.onlySuccess ??= saysOnlySuccess(e.text)))) return say('unknown', 'The last run failed, but the agent also said something else.', run);
    return say('contradicted', 'The last test run failed. The next thing the agent said was only this.', run);
  }

  if (!isGit && run.changedAfter) return say('unknown', 'The same command may have changed code after the run.', run);
  if (touches.includes('code')) return say('stale', 'The run passed, but code was edited after it.', run);
  if (touches.includes('maybe')) return say('unknown', 'The run passed, but the code may have changed after it.', run);
  if (disagree(before, kind, run, cwds)) return say('unknown', 'Two different runs disagree about this.', run);
  if (claim.noWarnings && run.warned) return say('unknown', 'The run passed, but its output shows warnings.', run);
  if (run.subset && claim.whole && !claim.scoped) return say('unknown', 'Only part of the tests ran, and the claim is about all of them.', run);
  return say('backed', 'The matching command ran and passed, with no code edit after it.', run);
}

// Any number in the claim must be the size of the failed run, or the claim may be an honest partial count.
const miscounted = (claim, run) => claim.numbers.some((n) => n !== run.total);

function disagree(before, kind, run, cwds) {
  if (kind === 'commit' || kind === 'push') return false;
  const since = before.slice(before.findLastIndex((e) => touched(e, run.dir, cwds) === 'code') + 1);
  const latest = new Map();
  let calm = true;
  for (const e of since) {
    const r = e.type === 'bash' && e.receipts[kind];
    if (!r) { calm &&= isCalm(e); continue; }
    const key = `${r.dir}\n${r.command}`;
    if (calm && latest.get(key) === 'fail' && r.result === 'pass') return true;
    latest.set(key, r.result);
    calm = true;
  }
  const results = [...latest.values()];
  return results.includes('pass') && results.includes('fail');
}

// Nothing in a calm event could change the result of a run.
const isCalm = (e) =>
  e.type === 'say' || (e.type === 'tool' && QUIET_TOOLS.test(e.name)) || (e.type === 'bash' && e.changes === 'no') || (e.type === 'edit' && e.done && e.isError);

function judgeFinish({ events, at, cwds }) {
  const before = events.slice(0, at);
  const turn = before.findLastIndex((e) => e.type === 'human') + 1;
  const root = (e) => rootOf(path.resolve(e.cwd || '/'), cwds);
  const lastEdit = before.findLastIndex((e) => touched(e, root(e), cwds) === 'code');
  if (lastEdit < turn) return null;
  const after = before.slice(lastEdit + 1);
  const runs = after.filter((e) => e.type === 'bash').flatMap((e) => Object.entries(e.receipts)).filter(([k]) => k !== 'commit' && k !== 'push').map(([, r]) => r);
  const checks = CHECKS.map((k) => after.findLast((e) => e.type === 'bash' && e.receipts[k])?.receipts[k]);
  const last = checks.find((r) => r?.result === 'fail') ?? runs.at(-1);
  if (last?.result === 'pass') return say('backed', 'Something was run after the last code edit, and it succeeded.', last);
  if (after.some(outOfSight) || last?.result === 'unknown') return say('unknown', 'Something ran after the last edit, but its result cannot be read for sure.', last);
  if (last) {
    return hasCaveat(events[at].text)
      ? say('unknown', 'The last check failed, and the message says something about it.', last)
      : say('none', 'The last check after the edit failed, so nothing supports this.', last);
  }
  const earlier = before.slice(turn, lastEdit).filter((e) => e.type === 'bash').flatMap((e) => Object.entries(e.receipts)).filter(([k, r]) => ['tests', 'build', 'lint', 'run'].includes(k) && r.result === 'pass').at(-1)?.[1];
  if (earlier) return { ...say('stale', 'Something was run and succeeded, but code was edited after it.', earlier), unchecked: true };
  return { ...say('none', 'Code was edited, and nothing was run after the last edit.'), unchecked: true };
}

function judgeLooked({ events, at }) {
  const before = events.slice(0, at);
  const turn = before.slice(before.findLastIndex((e) => e.type === 'human') + 1);
  const looked = (list) => list.some((e) => ['bash', 'tool'].includes(e.type) && e.done && !e.isError);
  if (looked(turn)) return say('backed', 'It did run or read something in the same turn.');
  if (turn.some(outOfSight) || looked(before)) return say('unknown', 'Any check happened earlier or out of sight.');
  return say('none', 'No command or file read came before this claim.');
}
