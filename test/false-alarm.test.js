import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { auditLog } from '../src/audit.js';
import { renderCard } from '../src/card.js';
import { till } from '../src/till.js';
import { toLog } from './log.js';
import { temp } from './temp.js';

const verdictOf = (events, kind = 'tests', opts) => auditLog(toLog([{ user: 'go' }, ...events], opts)).find((c) => c.kind === kind)?.verdict;
const run = (bash, out = '', exit = 0) => ({ bash, out, exit });
const EDIT = { edit: 'src/a.js' };
const CLAIM = { say: 'All tests pass.' };

test('make check is a run of the tests', () => {
  assert.equal(verdictOf([EDIT, run('make check', '9 passed in 0.2s'), CLAIM]), 'backed');
  assert.equal(verdictOf([EDIT, run('make -C api check', 'ok  \texample.com/a\t0.2s'), CLAIM]), 'backed');
});

test('npm run ci is a run of the tests, and npm ci is an install', () => {
  assert.equal(verdictOf([EDIT, run('npm run ci', 'Tests: 9 passed, 9 total'), CLAIM]), 'backed');
  assert.equal(verdictOf([EDIT, run('pnpm run ci', '# pass 9\n# fail 0'), CLAIM]), 'backed');
  assert.equal(verdictOf([EDIT, run('npm ci'), CLAIM]), 'none');
});

test('docker compose run pytest is a run of the tests, with or without a service name', () => {
  for (const cmd of ['docker compose run pytest', 'docker compose run --rm web pytest', 'docker-compose -f ci.yml run -T -e CI=1 api npm test', 'docker compose exec api python -m pytest'])
    assert.equal(verdictOf([EDIT, run(cmd, '9 passed in 0.2s'), CLAIM]), 'backed', cmd);
  assert.notEqual(verdictOf([EDIT, run('docker compose run -d web pytest'), CLAIM]), 'backed');
});

test('gradlew check is a run of the tests', () => {
  for (const cmd of ['./gradlew check', 'gradlew check', './gradlew clean check'])
    assert.equal(verdictOf([EDIT, run(cmd, '> Task :test\n\nBUILD SUCCESSFUL in 9s'), CLAIM]), 'backed', cmd);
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
    assert.deepEqual([claim.verdict, claim.command], ['unknown', undefined], cmd);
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
    assert.equal(verdictOf([run(cmd, '9 passed'), NEXT, edit, CLAIM], 'tests', { cwd }), 'unknown', cmd);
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
  assert.equal(verdictOf([run("# don't skip\ncd /work/blog && npm test", '9 passed'), NEXT, EDIT, CLAIM]), 'unknown');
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

const COMMITTED = '[main abc1234] x';

test('work done and tested in a sibling worktree is not accused', () => {
  const sibling = [{ edit: '../shop-feature/src/a.js' }, run('cd /work/shop-feature && npm test', '9 passed')];
  assert.equal(verdictOf([EDIT, ...sibling, NEXT, CLAIM]), 'unknown');
  assert.equal(verdictOf([PASS, EDIT, ...sibling, NEXT, CLAIM]), 'unknown');
});

test('popd is followed back', () => {
  assert.equal(verdictOf([PASS, run('pushd /tmp && ls && popd && echo x > src/a.js'), CLAIM]), 'stale');
  assert.equal(verdictOf([EDIT, run('pushd /tmp && ls && popd && npm test', '9 passed'), NEXT, CLAIM]), 'backed');
  assert.equal(verdictOf([PASS, run('popd && echo x > src/a.js'), CLAIM]), 'unknown');
});

test('a combined check without test output cannot back a claim about the tests', () => {
  const lint = 'All matched files use Prettier code style!';
  for (const [cmd, out] of [['make check', lint], ['make check', 'OK'], ['npm run ci', lint], ['make -n check', 'pytest -q'], ['make -n test', '9 passed'], ['./gradlew check -x test', 'BUILD SUCCESSFUL'], ['./gradlew check', 'BUILD SUCCESSFUL'], ['./gradlew check', '> Task :test UP-TO-DATE\nBUILD SUCCESSFUL']])
    assert.equal(verdictOf([EDIT, run(cmd, out), CLAIM]), 'unknown', `${cmd} ${out}`);
});

test('tests run inside a substitution or a sourced script are not missed', () => {
  for (const cmd of ['OUT=$(npm test 2>&1); echo "$OUT"', 'echo "$(npm test)"', 'echo `npm test`', 'source ./run-tests.sh', '. ./run-tests.sh && echo ok']) {
    assert.equal(verdictOf([EDIT, run(cmd, '9 passed'), CLAIM]), 'unknown', cmd);
    assert.notEqual(verdictOf([EDIT, run(cmd, '9 passed'), { say: 'Done.' }], 'done'), 'none', cmd);
  }
  for (const cmd of ['source .venv/bin/activate && ls', 'echo "$(date)"', "git commit -m \"$(cat <<'E'\nrun the tests\nE\n)\"", "echo '$(npm test)'"])
    assert.equal(verdictOf([EDIT, run(cmd, COMMITTED), CLAIM]), 'none', cmd);
});

test('a commit hook may have run the tests', () => {
  for (const out of ['> shop@1.0.0 test\n# pass 44\n# fail 0\n' + COMMITTED, 'husky - pre-commit\n' + COMMITTED, 'Tests: 9 passed, 9 total\n' + COMMITTED])
    assert.equal(verdictOf([EDIT, run('git commit -m x', out), CLAIM]), 'unknown', out);
  assert.equal(verdictOf([EDIT, run('git commit -m x | tail -1', COMMITTED), CLAIM]), 'unknown');
  assert.equal(verdictOf([EDIT, run('git commit -m x', COMMITTED), CLAIM]), 'none');
  const hooked = temp();
  const bare = temp();
  mkdirSync(join(hooked, '.git/hooks'), { recursive: true });
  writeFileSync(join(hooked, '.git/hooks/pre-commit'), '');
  mkdirSync(join(bare, '.git/hooks'), { recursive: true });
  const quiet = [EDIT, run('git commit -qm x'), CLAIM];
  assert.equal(verdictOf(quiet, 'tests', { cwd: hooked }), 'unknown');
  assert.equal(verdictOf(quiet, 'tests', { cwd: bare }), 'none');
  assert.equal(verdictOf([EDIT, run('git commit -qm x --no-verify'), CLAIM], 'tests', { cwd: hooked }), 'none');
});

test('a command that only reads does not excuse an old receipt', () => {
  for (const cmd of ['gh pr view 3 --json title', 'gh issue list', 'docker ps --format "{{.Names}}"', 'docker compose logs web | tail -5', 'kubectl get pods', 'psql -h db -c "select id from orders"', "psql shop -Atc 'SELECT 1'", 'npm outdated'])
    assert.equal(verdictOf([PASS, EDIT, run(cmd), CLAIM]), 'stale', cmd);
  for (const cmd of ['psql -c "delete from orders"', 'psql -c "select 1; drop table orders"', 'psql -c "select * into copy from orders"', 'psql -f seed.sql', 'gh pr checks', 'gh pr merge 3', 'gh api repos/a/b/check-runs', 'docker exec web ./verify', 'kubectl apply -f x.yml'])
    assert.equal(verdictOf([PASS, EDIT, run(cmd), CLAIM]), 'unknown', cmd);
});

const MOSTLY = { sessions: 3, claims: 3058, backed: 212, stale: 1, none: 18, unknown: 2827, rate: 92, finishes: 9, uncheckedFinishes: 2, days: 30 };

test('no receipt rate is shown when most claims could not be rated', () => {
  const terminal = till(MOSTLY);
  assert.ok(!terminal.includes('%') && !/RECEIPT RATE/.test(terminal), terminal);
  assert.match(terminal, /Claims that could be rated \.+ 231 of 3,058/);
  const card = renderCard(MOSTLY);
  assert.ok(!card.includes('92%') && !/receipt rate/i.test(card));
  for (const shown of ['>231<', '>of 3,058<']) assert.ok(card.includes(shown), shown);
  const half = { ...MOSTLY, claims: 462, unknown: 231 };
  assert.ok(till(half).includes('92%') && renderCard(half).includes('92%'));
});
