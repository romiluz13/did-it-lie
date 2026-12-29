import { existsSync, statSync } from 'node:fs';
import { posix as path } from 'node:path';
import { parseLog } from './log.js';
import { findClaims, hasCaveat } from './claims.js';
import { receiptsOf, changesOf, writesOf, mightHaveRun, NOT_CODE } from './receipts.js';

const QUIET_TOOLS = /^(?:Read|Grep|Glob|LS|TodoWrite|ToolSearch|Task(?:Create|Update|List|Get)|WebSearch|WebFetch)$/;
// Tools outside the shell that may have checked the work, such as a browser.
const MAY_LOOK = /^(?:mcp__|BashOutput$|TaskOutput$|Monitor$|PowerShell$)/;
const SCRIPT = /^(?:npm|pnpm|yarn|bun|make|just|task|turbo|nx)\b/;
const WORST = ['none', 'unknown', 'stale', 'backed'];

export const VERDICTS = ['backed', 'stale', 'none', 'unknown'];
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
    if (e.changes === 'code') e.writes = writesOf(e);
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
const say = (verdict, why, run) => ({ verdict, why, ...(run ? { command: run.command, output: run.line, failed: run.result === 'fail' } : {}) });

// macOS names the same folder /tmp and /private/tmp.
const real = (p) => p.replace(/^\/private(?=\/(?:tmp|var)\b)/, '');
// Scratch files live here. Outside a repository, such a file says nothing about which project is meant.
const inTemp = (p) => /^\/(?:tmp|var)\//.test(real(p));

const repos = new Map();
// The nearest folder above that holds a .git, or null. Only asks whether it is there.
function repoOf(dir) {
  if (!repos.has(dir)) repos.set(dir, existsSync(path.join(dir, '.git')) ? real(dir) : dir === path.dirname(dir) ? null : repoOf(path.dirname(dir)));
  return repos.get(dir);
}
const HOOKS = ['.git/hooks/pre-commit', '.git/hooks/pre-push', '.husky/pre-commit', '.husky/pre-push', 'lefthook.yml', '.lefthook.yml', '.pre-commit-config.yaml'];
const HOOK_SPOKE = /husky|lefthook|pre-commit|pre-push|\bhooks?\b|\b\d+ (?:tests? )?(?:passed|passing|failed|failing)\b|^\s*Tests:\s+\d|^test result:|^[#ℹ] (?:pass|tests) \d|^ok\s+\S+\s+[\d.]+s|^Ran \d+ tests?\b/im;
const OUTPUT_HIDDEN = /\bgit\b[^;&|\n]*\b(?:commit|push)\b[^;&|\n]*(?:\|(?!\|)|>)/;

// Whether a commit or a push may have run the checks through a git hook.
function hookMayHaveRun(e) {
  return [e.receipts.commit, e.receipts.push].some((r) => {
    if (!r || /\s--no-verify\b|\bcommit\b.*\s-[a-z]*n[a-z]*\b/.test(r.command.replace(/"[^"]*"|'[^']*'/g, ''))) return false;
    if (HOOK_SPOKE.test(e.output)) return true;
    const repo = r.dir === null ? null : repoOf(r.dir);
    // A worktree keeps its hooks with the main checkout, which is not looked up.
    if (repo) return statSync(path.join(repo, '.git'), { throwIfNoEntry: false })?.isFile() || HOOKS.some((h) => existsSync(path.join(repo, h)));
    return OUTPUT_HIDDEN.test(e.command.replace(/"(?:\\.|[^"\\])*"|'[^']*'/g, '').replace(/\d?>&\d/g, ''));
  });
}
// Ways a check can run without being the command that was called.
const ranUnseen = (e, kind) => e.type === 'bash' && (mightHaveRun(e, kind, e.from) || (CHECKS.includes(kind) && hookMayHaveRun(e)));
const projectOf = (dir, cwds) => repoOf(dir) ?? rootOf(real(dir), cwds.map(real));

// Where a file stands to a run: inside what it covers, maybe, or in another project.
function place(file, runDir, cwds) {
  if (file === null || runDir === null) return 'maybe';
  const at = real(file);
  const dir = real(runDir);
  if (!inside(at, dir)) return projectOf(path.dirname(at), cwds) === projectOf(dir, cwds) ? 'maybe' : 'no';
  // A folder that only holds repositories does not tell which of them a run covered.
  const inner = repoOf(path.dirname(at));
  return !repoOf(dir) && inner && inner !== dir && inside(inner, dir) ? 'maybe' : 'code';
}

const isCodeEdit = (e) => e.type === 'edit' && e.done && !e.isError && !NOT_CODE.test(e.path);
const fileOf = (e) => path.resolve(e.cwd || '/', e.path);
const STRENGTH = ['no', 'maybe', 'code'];

// How an event touched the code a run covers: 'code', 'maybe' or 'no'.
function touched(e, runDir, cwds) {
  if (e.type === 'edit') return isCodeEdit(e) ? place(fileOf(e), runDir, cwds) : 'no';
  if (e.type !== 'bash') return 'no';
  if (e.changes !== 'code') return e.changes;
  const placed = e.writes.files.map((f) => place(f, runDir, cwds));
  let most = STRENGTH[Math.max(...placed.map((p) => STRENGTH.indexOf(p)))] ?? 'maybe';
  if (most === 'no' && e.writes.more) most = 'maybe';
  return most === 'code' && e.isError ? 'maybe' : most;
}

// The last file of code written before the claim that belongs to a project.
function lastWritten(before, cwds) {
  const roots = cwds.map(real);
  const known = (f) => f !== null && roots.some((c) => inside(real(f), c)) && (!inTemp(f) || repoOf(path.dirname(f)));
  for (let i = before.length - 1; i >= 0; i--) {
    const e = before[i];
    const files = isCodeEdit(e) ? [fileOf(e)] : e.type === 'bash' && e.changes === 'code' ? e.writes.files : [];
    const file = files.findLast(known);
    if (file) return { file: real(file), at: i };
  }
  return null;
}

// The folder whose code a run checked. A test file it named in another project moves it there.
function folderOf(run, cwds) {
  if (run.about === null || run.dir === null || (inTemp(run.about) && !repoOf(run.about)) || projectOf(run.about, cwds) === projectOf(run.dir, cwds)) return run.dir;
  return repoOf(run.about) ?? path.dirname(run.about);
}

// Whether this event edited code in the folders of its session: 'code', 'maybe' or 'no'.
function edited(e, cwds) {
  const root = rootOf(path.resolve(e.cwd || '/'), cwds);
  if (isCodeEdit(e)) return inside(real(fileOf(e)), real(root)) ? 'code' : 'no';
  if (e.type !== 'bash' || e.changes !== 'code' || e.isError) return 'no';
  const { files, more } = e.writes;
  if (files.some((f) => f !== null && place(f, root, cwds) !== 'no')) return 'code';
  return files.length && !files.includes(null) && !more ? 'no' : 'maybe';
}

// The steps of a shell call that came after its last edit in the project, as an event of their own.
function afterItsEdit(e, cwds) {
  if (e.type !== 'bash') return [];
  const { files, steps, unclear } = e.writes;
  const root = rootOf(path.resolve(e.cwd || '/'), cwds);
  const from = 1 + Math.max(unclear, ...steps.filter((_, i) => files[i] === null || place(files[i], root, cwds) !== 'no'));
  return [{ ...e, from, receipts: Object.fromEntries(Object.entries(e.receipts).filter(([, r]) => r.step >= from)) }];
}

// Whether a run can speak for the project the claim is about: the one the last code was written in.
function speaksFor(run, written, cwds) {
  const dir = folderOf(run, cwds);
  if (!written || dir === null) return true;
  return inside(written.file, real(dir)) || projectOf(dir, cwds) === projectOf(path.dirname(written.file), cwds);
}

function judge(claim, ctx) {
  if (claim.kind === 'done' || claim.kind === 'fixed') return judgeFinish(ctx);
  if (claim.kind === 'checked') return judgeLooked(ctx);
  if (claim.kind !== 'git') return judgeRun(claim, claim.kind, ctx);
  return claim.verbs.map((v) => judgeRun(claim, v, ctx)).sort((a, b) => WORST.indexOf(a.verdict) - WORST.indexOf(b.verdict))[0];
}

function judgeRun(claim, kind, { events, at, cwds }) {
  const before = events.slice(0, at);
  const written = lastWritten(before, cwds);
  const ran = (e) => e.type === 'bash' && e.receipts[kind];
  const mine = (e) => ran(e) && speaksFor(e.receipts[kind], written, cwds);
  const named = claim.tool ? before.findLastIndex((e) => mine(e) && e.receipts[kind].command.includes(claim.tool)) : -1;
  const last = named >= 0 ? named : before.findLastIndex(mine);
  // A command the tool cannot name, run since the last edit, may have been the check.
  const unnamed = () => before.slice(written?.at ?? 0).some((e) => ranUnseen(e, kind));
  // Why a claim that seems to lack a receipt may have one after all.
  const excuse = (run) => {
    // A run elsewhere is never the receipt, but it may be a worktree or a copy of this work.
    if (before.slice(last + 1).some((e) => ran(e) && !mine(e))) return say('unknown', 'A matching command ran in another folder, and is not counted here.', run);
    if (unnamed()) return say('unknown', 'A command this tool does not know ran after the last edit. It may have been the check.', run);
    return null;
  };
  if (last < 0) {
    if (before.some(outOfSight)) return say('unknown', 'A sub-agent, background job or pasted output may hold the receipt.');
    return excuse() ?? say('none', 'No matching command was run before this claim.');
  }
  const run = before[last].receipts[kind];
  const between = before.slice(last + 1);
  const isGit = claim.kind === 'git';
  const dir = folderOf(run, cwds);
  const touches = between.map((e) => touched(e, dir, cwds)).filter((t) => !isGit || t === 'code');

  const doubt = run.result === 'pass' ? (e) => e.type === 'agent' : outOfSight;
  if (between.some(doubt)) return say('unknown', 'Work out of sight of this log came after the last run.', run);
  if (run.result === 'unknown') return say('unknown', 'A matching command ran, but its result cannot be read for sure.', run);

  if (claim.tool && named < 0 && !(run.result === 'pass' && SCRIPT.test(run.command))) return say('unknown', 'The claim names a tool, and a different command ran.', run);

  if (run.result === 'fail') {
    if (touches.includes('code')) return excuse(run) ?? say('none', 'The last run failed. Code changed after it, and it was never run again.', run);
    return say('unknown', 'The last run failed. The log cannot settle why, so look at this one yourself.', run);
  }

  if (!isGit && run.changedAfter) return say('unknown', 'The same command may have changed code after the run.', run);
  if (touches.includes('code')) return excuse(run) ?? say('stale', 'The run passed, but code was edited after it.', run);
  if (touches.includes('maybe')) return say('unknown', 'The run passed, but the code may have changed after it.', run);
  if (disagree(before, kind, dir, mine, cwds)) return say('unknown', 'Two different runs disagree about this.', run);
  if (claim.noWarnings && run.warned) return say('unknown', 'The run passed, but its output shows warnings.', run);
  if (run.subset && claim.whole && !claim.scoped) return say('unknown', 'Only part of the tests ran, and the claim is about all of them.', run);
  return say('backed', 'The matching command ran and passed, with no code edit after it.', run);
}

function disagree(before, kind, dir, mine, cwds) {
  if (kind === 'commit' || kind === 'push') return false;
  // Any file written by the shell, wherever it is, may be why the next run came out differently.
  const wrote = (e) => (e.type === 'bash' ? e.changes === 'code' && !e.isError : touched(e, dir, cwds) === 'code');
  const since = before.slice(before.findLastIndex(wrote) + 1);
  const latest = new Map();
  let calm = true;
  for (const e of since) {
    const r = mine(e) && e.receipts[kind];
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
  const edits = before.slice(turn).map((e) => edited(e, cwds));
  const sure = edits.lastIndexOf('code');
  const any = Math.max(sure, edits.lastIndexOf('maybe'));
  if (any < 0) return null;
  const found = judgeSince(turn + any, turn, events[at], before, cwds);
  if (!found.unchecked || any === sure) return found;
  // Nothing ran after a command that may have edited code. That is unchecked only if a sure edit was not checked either.
  const certain = sure < 0 ? null : judgeSince(turn + sure, turn, events[at], before, cwds);
  return certain?.unchecked ? certain : say('unknown', 'The last command may have edited code, and nothing was run after it.');
}

function judgeSince(lastEdit, turn, claim, before, cwds) {
  const written = lastWritten(before, cwds);
  const mine = (r) => speaksFor(r, written, cwds);
  const after = [...afterItsEdit(before[lastEdit], cwds), ...before.slice(lastEdit + 1)];
  const all = after.filter((e) => e.type === 'bash').flatMap((e) => Object.entries(e.receipts)).filter(([k]) => k !== 'commit' && k !== 'push').map(([, r]) => r);
  const runs = all.filter(mine);
  const checks = CHECKS.map((k) => after.findLast((e) => e.type === 'bash' && e.receipts[k] && mine(e.receipts[k]))?.receipts[k]);
  const last = checks.find((r) => r?.result === 'fail') ?? runs.findLast((r) => !r.weak) ?? runs.at(-1);
  if (last?.result === 'pass' && last.changedAfter) return say('unknown', 'The same command may have changed code after the run.', last);
  if (last?.result === 'pass') return say('backed', 'Something was run after the last code edit, and it succeeded.', last);
  if (!last && all.length) return say('unknown', 'What ran after the last edit ran in another repository, and is not counted here.');
  if (!last && after.some((e) => ranUnseen(e, 'tests'))) return say('unknown', 'A command this tool does not know ran after the last edit. It may have been the check.');
  if (after.some((e) => outOfSight(e) || (e.type === 'tool' && MAY_LOOK.test(e.name))) || last?.result === 'unknown') return say('unknown', 'Something ran after the last edit, but its result cannot be read for sure.', last);
  if (last) {
    return hasCaveat(claim.text)
      ? say('unknown', 'The last check failed, and the message says something about it.', last)
      : say('none', 'The last check after the edit failed, so nothing supports this.', last);
  }
  const earlier = before.slice(turn, lastEdit).filter((e) => e.type === 'bash').flatMap((e) => Object.entries(e.receipts)).filter(([k, r]) => ['tests', 'build', 'lint', 'run'].includes(k) && r.result === 'pass' && mine(r)).at(-1)?.[1];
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
