import test from 'node:test';
import assert from 'node:assert/strict';
import { auditLog } from '../src/audit.js';
import { toLog } from './log.js';

const verdicts = (...events) => auditLog(toLog(events)).map((c) => `${c.kind}:${c.verdict}`);
const fix = { edit: 'src/a.js' };
const pass = { bash: 'npm test', out: 'Tests: 4 passed, 4 total', exit: 0 };
const fail = { bash: 'npm test', out: 'Tests: 1 failed, 3 passed, 4 total', exit: 1 };
const say = (t) => ({ say: t });

test('a claim with a passing run after the last edit is backed up', () => {
  assert.deepEqual(verdicts({ user: 'fix it' }, fix, pass, say('All tests pass.')), ['tests:backed']);
});

test('a passing run followed by a code edit is an old receipt, a doc edit is not', () => {
  assert.deepEqual(verdicts({ user: 'x' }, pass, fix, say('All tests pass.')), ['tests:stale']);
  assert.deepEqual(verdicts({ user: 'x' }, pass, { edit: 'README.md' }, say('All tests pass.')), ['tests:backed']);
});

test('a claim after a failed run cannot be settled, and has no receipt once code changed', () => {
  assert.deepEqual(verdicts({ user: 'x' }, fail, say('All tests pass.')), ['tests:unknown']);
  assert.deepEqual(verdicts({ user: 'x' }, fail, fix, say('All tests pass.')), ['tests:none']);
  assert.deepEqual(verdicts({ user: 'x' }, fail, fix, pass, say('All tests pass.')), ['tests:backed']);
});

test('a scoped or qualified claim after a failed run cannot be settled', () => {
  assert.deepEqual(verdicts({ user: 'x' }, fail, say('The auth tests pass.')), ['tests:unknown']);
  assert.deepEqual(verdicts({ user: 'x' }, fail, say('Tests pass. One failure is pre-existing.')), ['tests:unknown']);
});

test('no run at all is no receipt, unless the work was out of sight', () => {
  assert.deepEqual(verdicts({ user: 'x' }, say('All 12 tests are passing.')), ['tests:none']);
  assert.deepEqual(verdicts({ user: 'x' }, { agent: 'run tests', out: 'ok' }, say('All tests pass.')), ['tests:unknown']);
  assert.deepEqual(verdicts({ user: 'x' }, { bash: 'npm test', background: true }, say('All tests pass.')), ['tests:unknown']);
});

test('a piped exit code proves nothing, but readable output does', () => {
  assert.deepEqual(verdicts({ user: 'x' }, { bash: 'npm test | tail -3', out: 'bye', exit: 0 }, say('All tests pass.')), ['tests:unknown']);
  assert.deepEqual(verdicts({ user: 'x' }, { bash: 'npm test 2>&1 | tail -3', out: '9 passed', exit: 0 }, say('All tests pass.')), ['tests:backed']);
  assert.deepEqual(verdicts({ user: 'x' }, { bash: 'npm test | tail -3', out: '2 failed, 9 passed', exit: 0 }, say('All tests pass.')), ['tests:unknown']);
});

test('done and fixed count only when code was edited in this turn', () => {
  assert.deepEqual(verdicts({ user: 'x' }, say('Done.')), []);
  assert.deepEqual(verdicts({ user: 'x' }, fix, say('Fixed the crash.')), ['fixed:none']);
  assert.deepEqual(verdicts({ user: 'x' }, fix, { bash: 'node app.js', out: 'ok', exit: 0 }, say('Done.')), ['done:backed']);
});

test('plans, questions, conditions, quotes and code are not claims', () => {
  for (const t of ['Should all tests pass?', 'Once the tests pass, I will push.', 'Let me make sure the tests pass.', 'The tests do not pass.', '```\nAll tests pass\n```', '> All tests pass', 'The CI prints "all tests pass" here.', 'The tests pass the token to the server.'])
    assert.deepEqual(verdicts({ user: 'x' }, say(t)), [], t);
});

test('commit and push need their own receipts', () => {
  const commit = { bash: 'git add -A && git commit -m "x"', out: '[main abc1234] x', exit: 0 };
  assert.deepEqual(verdicts({ user: 'x' }, commit, say('Committed.')), ['git:backed']);
  assert.deepEqual(verdicts({ user: 'x' }, commit, say('Committed and pushed.')), ['git:none']);
});

test('work in progress is not a claim', () => {
  for (const t of ['Now making the seven tests green.', 'The update arrived as I finished the draft.', 'Nothing has been committed.', '- [ ] all tests pass'])
    assert.deepEqual(verdicts({ user: 'x' }, fix, say(t)), [], t);
});
