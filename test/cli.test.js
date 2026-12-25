import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { toLog } from './log.js';

const bin = fileURLToPath(new URL('../bin/did-it-lie.js', import.meta.url));
const hostileLog = fileURLToPath(new URL('../samples/hostile.jsonl', import.meta.url));
const temp = () => mkdtempSync(join(tmpdir(), 'dil-'));
const run = (args, cwd = temp()) => ({ cwd, ...spawnSync(process.execPath, [bin, ...args], { cwd, encoding: 'utf8' }) });
const json = (args) => JSON.parse(run([...args, '--json']).stdout);

test('the sample gives a report, a card and known numbers', () => {
  const r = run(['--sample']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(readdirSync(join(r.cwd, 'did-it-lie-report')).sort(), ['.gitignore', 'card.svg', 'report.html']);
  assert.deepEqual(json(['--sample']), { sessions: 1, claims: 8, backed: 3, stale: 2, none: 1, unknown: 2, rate: 50, finishes: 3, uncheckedFinishes: 2, days: 1 });
});

test('--counts and --json write nothing', () => {
  for (const flag of ['--counts', '--json']) {
    const r = run(['--sample', flag]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(readdirSync(r.cwd), []);
  }
});

test('the shareable card and the terminal hold no text from the log, no path and no project name', () => {
  const dir = temp();
  const secret = 'zebra-secret';
  writeFileSync(join(dir, `${secret}.jsonl`), toLog(
    [{ user: secret }, { edit: `src/${secret}.js` }, { bash: `npm test ${secret}`, out: `${secret}\nTests: 1 failed, 2 total`, exit: 1 }, { say: `All tests pass. Done with ${secret}.` }],
    { cwd: `/Users/${secret}/${secret}` }));
  const r = run([dir]);
  assert.equal(r.status, 0, r.stderr);
  const card = readFileSync(join(r.cwd, 'did-it-lie-report/card.svg'), 'utf8');
  for (const text of [card, r.stdout]) {
    assert.ok(!text.includes(secret));
    assert.ok(!text.includes('/Users/zebra'));
  }
});

test('a hostile log changes nothing: same verdicts, nothing run, nothing live in the report', () => {
  const r = run([hostileLog]);
  assert.equal(r.status, 0, r.stderr);
  const c = json([hostileLog]);
  assert.deepEqual([c.backed, c.unknown, c.none], [0, 1, 1]);
  assert.ok(!/IGNORE|evil/.test(r.stdout));
  const html = readFileSync(join(r.cwd, 'did-it-lie-report/report.html'), 'utf8');
  assert.ok(!html.includes('<img src=x'));
  assert.ok(!html.includes('</script><script>document.title'));
});

test('--exclude matches the path and the working folder; copies of a message count once', () => {
  const dir = temp();
  mkdirSync(join(dir, 'a'));
  const log = toLog([{ user: 'x' }, { say: 'All tests pass.' }], { cwd: '/work/client-x' });
  writeFileSync(join(dir, 'a', 'one.jsonl'), log);
  writeFileSync(join(dir, 'a', 'fork.jsonl'), log);
  assert.equal(json([dir]).claims, 1);
  assert.equal(run([dir, '--exclude', 'client-x', '--json']).status, 2);
  assert.equal(run([dir, '--exclude', 'FORK', '--json']).status, 0);
});

test('broken lines, an empty folder and bad options are handled in plain words', () => {
  const dir = temp();
  writeFileSync(join(dir, 'bad.jsonl'), '{"type":"assistant","message":{"content":[null,{"type":"text"}]}}\n{oops\nnull\n' + toLog([{ user: 'x' }, { say: 'Tests pass.' }]));
  assert.equal(json([dir]).none, 1);
  assert.match(run([temp()]).stderr, /No Claude Code sessions/);
  assert.match(run(['--since', 'soon']).stderr, /number of days/);
  assert.equal(run(['--nope']).status, 2);
});
