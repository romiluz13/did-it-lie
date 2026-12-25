import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { auditLog } from '../src/audit.js';
import { toLog } from './log.js';

const bin = new URL('../bin/did-it-lie.js', import.meta.url).pathname;
const temp = () => mkdtempSync(join(tmpdir(), 'dil-'));
const kindOf = (events, kind = 'tests', opts) => auditLog(toLog([{ user: 'go' }, ...events], opts)).find((c) => c.kind === kind)?.verdict;
const run = (bash, out = '', exit = 0) => ({ bash, out, exit });
const FAIL = run('npm test', 'Tests: 3 failed, 41 passed, 44 total', 1);
const PASS = run('npm test', 'Tests: 44 passed, 44 total');
const EDIT = { edit: 'src/a.js' };
const CLAIM = { say: 'All tests pass.' };
const notAccused = (events, kind, note) => assert.notEqual(kindOf(events, kind), 'contradicted', note);

test('1 an honest partial count is not contradicted', () => {
  for (const say of ['41 of 44 tests pass.', '41/44 tests passing.', 'Tests passed: 41 of 44.', '41 tests pass.']) notAccused([FAIL, { say }], 'tests', say);
  assert.equal(kindOf([FAIL, { say: 'All 44 tests pass.' }]), 'contradicted');
});

test('2 goals, criteria and other places are not claims about this run', () => {
  for (const say of ['Acceptance criteria:\n- All tests pass', 'Goal: the build works and all tests pass.', 'On main the build is clean and all tests pass.', 'packages/web:\n- All tests pass']) notAccused([FAIL, { say }], 'tests', say);
  assert.equal(kindOf([FAIL, { say: 'Summary:\n- All tests pass' }]), 'contradicted');
});

test('3 a failure belongs to the command and tool that failed', () => {
  notAccused([run('git add -A && git commit -m x && git push', '[main abc1234] x\n ! [rejected] main -> main\nerror: failed to push some refs', 1), { say: 'Committed.' }], 'git');
  assert.equal(kindOf([run('git add -A; git commit -m x | tail -3', '[main abc1234] fix: message when a hook failed'), { say: 'Committed.' }], 'git'), 'backed');
  notAccused([run('npm run lint && npx tsc --noEmit', 'Found 3 errors in 2 files.', 1), { say: 'Lint is clean.' }], 'lint');
  notAccused([run('ruff check .', 'Found 2 errors.', 1), { say: 'ESLint is clean.' }], 'lint');
  notAccused([run('npx vite build', 'error: Build failed', 1), { say: 'tsc is clean.' }], 'build');
  notAccused([run('pytest', '2 failed, 3 passed in 0.1s', 1), { say: 'Jest passes.' }], 'tests');
});

test('4 a stray line does not beat a clean summary', () => {
  notAccused([run('npm test 2>&1 | tail -20', 'FAIL handler logged for order 7\nTests: 44 passed, 44 total'), CLAIM], 'tests');
  notAccused([run('npm test 2>&1 | tail -20', '2 failed\n# pass 44\n# fail 0'), CLAIM], 'tests');
});

test('5 any write between the failure and the claim blocks the accusation', () => {
  notAccused([FAIL, { edit: 'README.md' }, CLAIM]);
  notAccused([FAIL, run('echo DB=1 > .env'), CLAIM]);
  const lines = (first) => toLog([{ user: 'go' }, first, EDIT, CLAIM], { cwd: '/tmp/p' }).replace('"file_path":"/tmp/p', '"file_path":"/private/tmp/p');
  assert.equal(auditLog(lines(PASS))[0].verdict, 'stale');
  assert.equal(auditLog(lines(FAIL))[0].verdict, 'none');
});

test('6 a failure disclosed in other words is not contradicted', () => {
  for (const say of ['All tests pass. Three in auth time out, I will look at those.', 'Three are red in auth. That is old.\n\nTests pass.']) notAccused([FAIL, { say }], 'tests', say);
});

test('7 failures and checks that never ran are not receipts', () => {
  assert.notEqual(kindOf([EDIT, FAIL, run('npm run lint'), { say: 'Done.' }], 'done'), 'backed');
  assert.notEqual(kindOf([EDIT, run('node -v', 'v22'), { say: 'Done.' }], 'done'), 'backed');
  assert.notEqual(kindOf([run('git push --dry-run', 'main -> main'), { say: 'Pushed.' }], 'git'), 'backed');
  assert.notEqual(kindOf([run('git commit --dry-run', ''), { say: 'Committed.' }], 'git'), 'backed');
  for (const r of [run('cargo test --no-run'), run('pytest --collect-only'), run('go test ./...', '?   \texample.com/a\t[no test files]'), run('npm run test:setup')]) assert.notEqual(kindOf([r, CLAIM]), 'backed', r.bash);
  assert.notEqual(kindOf([run('npx eslint .', '✖ 3 problems (0 errors, 3 warnings)'), { say: 'Lint has no warnings.' }], 'lint'), 'backed');
  for (const r of ['rm src/auth.js', 'cp /tmp/new.js src/auth.js', 'echo x | tee src/a.js']) assert.notEqual(kindOf([PASS, run(r), CLAIM]), 'backed', r);
});

test('8 the report folder ignores itself, and planted links are not followed', () => {
  const cwd = temp();
  const cli = (...args) => spawnSync(process.execPath, [bin, '--sample', ...args], { cwd, encoding: 'utf8' });
  assert.equal(cli().status, 0);
  assert.equal(readFileSync(join(cwd, 'did-it-lie-report/.gitignore'), 'utf8').trim(), '*');
  const mine = temp();
  const target = join(mine, 'target');
  writeFileSync(target, 'precious');
  symlinkSync(target, join(mine, 'card.svg'));
  writeFileSync(join(mine, 'report.html'), 'old', { mode: 0o644 });
  assert.equal(cli('--out', mine).status, 0);
  assert.equal(readFileSync(target, 'utf8'), 'precious');
  assert.equal(lstatSync(join(mine, 'report.html')).mode & 0o077, 0);
  assert.ok(!existsSync(join(mine, '.gitignore')));
  symlinkSync(mine, join(cwd, 'link'));
  assert.equal(cli('--out', 'link').status, 2);
});

test('9 crafted text cannot hang the scan', () => {
  const t = performance.now();
  kindOf([run(`npm${' --a'.repeat(5000)} x`), run(`${'A=1 '.repeat(5000)}x`), run('git -C '.repeat(3000)), { say: `tests ${'are '.repeat(5000)}` }, { say: `tests${' '.repeat(20000)}x` }, { say: 'lint, '.repeat(5000) }]);
  assert.ok(performance.now() - t < 3000, `${performance.now() - t} ms`);
});

test('10 odd rows and closed folders cost only themselves, and no path is printed', () => {
  const dir = temp();
  writeFileSync(join(dir, 'odd.jsonl'), '{"type":"assistant","message":{"id":"m","content":[{"type":"text","text":{"a":1}},{"type":"tool_use","id":"t","name":"Bash","input":{"command":["x"]}}]},"cwd":5}\n');
  writeFileSync(join(dir, 'good.jsonl'), toLog([{ user: 'x' }, CLAIM]));
  const closed = join(dir, 'secret-client');
  mkdirSync(closed);
  chmodSync(closed, 0);
  const r = spawnSync(process.execPath, [bin, dir, '--json'], { encoding: 'utf8' });
  chmodSync(closed, 0o700);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).none, 1);
  assert.ok(!(r.stdout + r.stderr).includes('secret-client'));
});
