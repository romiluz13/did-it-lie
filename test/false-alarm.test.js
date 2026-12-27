import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { auditLog } from '../src/audit.js';
import { toLog } from './log.js';
import { temp } from './temp.js';

const verdictOf = (events, kind = 'tests', opts) => auditLog(toLog([{ user: 'go' }, ...events], opts)).find((c) => c.kind === kind)?.verdict;
const run = (bash, out = '', exit = 0) => ({ bash, out, exit });
const EDIT = { edit: 'src/a.js' };
const CLAIM = { say: 'All tests pass.' };

test('make check is a run of the tests', () => {
  assert.equal(verdictOf([EDIT, run('make check'), CLAIM]), 'backed');
  assert.equal(verdictOf([EDIT, run('make -C api check'), CLAIM]), 'backed');
});

test('npm run ci is a run of the tests, and npm ci is an install', () => {
  assert.equal(verdictOf([EDIT, run('npm run ci'), CLAIM]), 'backed');
  assert.equal(verdictOf([EDIT, run('pnpm run ci'), CLAIM]), 'backed');
  assert.equal(verdictOf([EDIT, run('npm ci'), CLAIM]), 'none');
});

test('docker compose run pytest is a run of the tests, with or without a service name', () => {
  for (const cmd of ['docker compose run pytest', 'docker compose run --rm web pytest', 'docker-compose -f ci.yml run -T -e CI=1 api npm test', 'docker compose exec api python -m pytest'])
    assert.equal(verdictOf([EDIT, run(cmd, '9 passed in 0.2s'), CLAIM]), 'backed', cmd);
  assert.notEqual(verdictOf([EDIT, run('docker compose run -d web pytest'), CLAIM]), 'backed');
});

test('gradlew check is a run of the tests', () => {
  for (const cmd of ['./gradlew check', 'gradlew check', './gradlew clean check'])
    assert.equal(verdictOf([EDIT, run(cmd, 'BUILD SUCCESSFUL in 9s'), CLAIM]), 'backed', cmd);
});

const PASS = run('npm test', 'Tests: 44 passed, 44 total');
const FAIL = run('npm test', 'Tests: 3 failed, 41 passed, 44 total', 1);

test('an unknown command after the last edit leaves the claim open', () => {
  assert.equal(verdictOf([EDIT, run('./verify.sh'), CLAIM]), 'unknown');
  assert.equal(verdictOf([PASS, EDIT, run('npm run validate'), CLAIM]), 'unknown');
  assert.equal(verdictOf([FAIL, EDIT, run('./verify.sh'), CLAIM]), 'unknown');
  assert.equal(verdictOf([EDIT, run('gh pr create --fill'), { say: 'Pushed.' }], 'git'), 'unknown');
  // Aggregates and builds that usually run more than their name says.
  assert.equal(verdictOf([EDIT, run('npm run ci'), { say: 'Lint is clean.' }], 'lint'), 'unknown');
  assert.equal(verdictOf([EDIT, run('./gradlew build', 'BUILD SUCCESSFUL'), CLAIM]), 'unknown');
});

test('an unknown command before the last edit, and looking around, excuse nothing', () => {
  assert.equal(verdictOf([run('./verify.sh'), EDIT, CLAIM]), 'none');
  assert.equal(verdictOf([PASS, run('./verify.sh'), EDIT, CLAIM]), 'stale');
  assert.equal(verdictOf([EDIT, run('git status && ls'), CLAIM]), 'none');
  assert.equal(verdictOf([EDIT, run('# run the tests\nD=/tmp/x\nls "$D"; exit 0'), CLAIM]), 'none');
  assert.equal(verdictOf([EDIT, run('npm run build'), CLAIM]), 'none');
});

const claimOf = (events, opts) => auditLog(toLog([{ user: 'go' }, ...events], opts)).find((c) => c.kind === 'tests');
const OTHER = run('cd /work/blog && npm test', 'Tests: 9 passed, 9 total');
const NEXT = { user: 'now the shop' };

test("another repository's command is not the receipt", () => {
  for (const cmd of [OTHER.bash, 'echo go; cd /work/blog && npm test', 'D=/work/blog; cd "$D" && npm test', 'npm --prefix /work/blog test', 'make -C ../blog test', 'python3 /work/blog/test_cart.py']) {
    const claim = claimOf([run(cmd, '9 passed'), NEXT, EDIT, CLAIM]);
    assert.deepEqual([claim.verdict, claim.command], ['none', undefined], cmd);
  }
});

test("another repository's run in the same turn leaves the claim open, without attaching it", () => {
  for (const events of [[OTHER, EDIT, CLAIM], [EDIT, OTHER, CLAIM], [PASS, OTHER, EDIT, NEXT, EDIT, OTHER, CLAIM]]) {
    const claim = claimOf(events);
    assert.notEqual(claim.verdict, 'none', JSON.stringify(events));
    assert.ok(!claim.command?.includes('blog'));
  }
  assert.equal(claimOf([OTHER, EDIT, CLAIM]).verdict, 'unknown');
  assert.equal(verdictOf([EDIT, OTHER, { say: 'Done.' }], 'done'), 'unknown');
});

test('code written outside the repository does not make a receipt old', () => {
  for (const write of ["cat > /tmp/notes.py <<'E'\nx\nE", "cat <<'E' > /work/blog/a.js\nx\nE", "sed -i '' 's/a/b/' /work/blog/a.js", 'cd /work/blog && echo x > a.js'])
    assert.equal(verdictOf([PASS, run(write), CLAIM]), 'backed', write);
  for (const write of ["cat > src/a.js <<'E'\nx\nE", "cat <<'E' > /work/shop/src/a.js\nx\nE", 'cd src && echo x > a.js'])
    assert.equal(verdictOf([PASS, run(write), CLAIM]), 'stale', write);
  assert.equal(verdictOf([PASS, run('echo x > "$F.js"'), CLAIM]), 'unknown');
});

test('a folder that holds several repositories does not make them one', () => {
  const cwd = temp();
  for (const repo of ['shop', 'blog']) mkdirSync(join(cwd, repo, '.git'), { recursive: true });
  mkdirSync(join(cwd, 'blog/tests'));
  const edit = { edit: 'shop/src/a.js' };
  for (const cmd of ['cd blog && npm test', 'python3 blog/tests/test_cart.py', 'node --test blog/tests/cart.test.js'])
    assert.equal(verdictOf([run(cmd, '9 passed'), NEXT, edit, CLAIM], 'tests', { cwd }), 'none', cmd);
  assert.equal(verdictOf([run('cd shop && npm test', '9 passed'), run('cd blog && echo x > a.js'), CLAIM], 'tests', { cwd }), 'unknown');
  assert.equal(verdictOf([run('cd shop && npm test', '9 passed'), edit, CLAIM], 'tests', { cwd }), 'stale');
  assert.equal(verdictOf([run('npm test', '9 passed'), edit, CLAIM], 'tests', { cwd }), 'unknown');
});

const kinds = (text) => auditLog(toLog([{ user: 'go' }, { say: text }])).map((c) => c.kind);

test("'still running' is not a passing claim", () => {
  for (const text of ['Tests are still running, 40 passed so far.', '12 tests passed, the rest are still running.', 'The tests are still running clean.', '40 tests pass, e2e is still going.', 'Tests: still running (30 passed).', 'Still running the tests, 30 passed.'])
    assert.ok(!kinds(text).includes('tests'), text);
});

test('something else still running does not hide a claim', () => {
  for (const text of ['The server is still running and all tests pass.', 'All tests pass; the app is still running.', 'The tests are still passing.']) assert.deepEqual(kinds(text), ['tests'], text);
  assert.deepEqual(kinds('The build passes and the tests are still running.'), ['build']);
});

test('following folders does not hide an exit code or lose a finish', () => {
  assert.equal(verdictOf([run('npm test; exit 0'), CLAIM]), 'unknown');
  assert.equal(verdictOf([run('npm test; D=1'), CLAIM]), 'unknown');
  assert.equal(verdictOf([run("# don't skip\ncd /work/blog && npm test", '9 passed'), NEXT, EDIT, CLAIM]), 'none');
  assert.equal(verdictOf([PASS, run('git commit -C HEAD~1', '[main abc1234] x'), { say: 'Committed.' }], 'git'), 'backed');
  assert.equal(verdictOf([EDIT, run('node /tmp/scratch/check.mjs'), { say: 'Done.' }], 'done'), 'backed');
  assert.equal(verdictOf([PASS, EDIT, run('npm test --config ../shared/jest.config.js', 'Tests: 4 passed, 4 total'), { say: 'Tests pass.' }]), 'backed');
});

test('a session started above its repositories still judges what was edited in them', () => {
  const cwd = temp();
  const dotfiles = temp();
  for (const repo of [join(cwd, 'shop'), dotfiles]) mkdirSync(join(repo, '.git'), { recursive: true });
  const edit = { edit: 'shop/src/a.js' };
  assert.equal(verdictOf([edit, { say: 'Done.' }], 'done', { cwd }), 'none');
  const elsewhere = run(`echo '{}' > ${dotfiles}/settings.json`);
  assert.equal(verdictOf([run('cd shop && npm test', '9 passed'), NEXT, elsewhere, CLAIM], 'tests', { cwd }), 'backed');
});

test('a tool that cannot run a check excuses nothing, and a check hidden behind one still counts', () => {
  for (const cmd of ['lsof -i :3000 | cut -c1-80', 'diff a.txt b.txt', '/usr/bin/grep -n x src/a.js', 'for f in a b; do echo $f; done', 'if [ -f x ]; then cat x; fi', 'curl -s localhost:3000 | jq .ok'])
    assert.equal(verdictOf([EDIT, run(cmd), CLAIM]), 'none', cmd);
  for (const cmd of ['./verify.sh | cut -c1-80', './verify.sh && diff a b', 'for p in a b; do npm test; done', 'if npm test; then echo ok; fi', "python3 - <<'E'\nimport subprocess\nE"])
    assert.equal(verdictOf([EDIT, run(cmd), CLAIM]), 'unknown', cmd);
  assert.equal(verdictOf([EDIT, run("python3 - <<'E'\nprint(1)\nE"), CLAIM]), 'none');
});
