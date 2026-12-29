import test from 'node:test';
import assert from 'node:assert/strict';
import { auditLog } from '../src/audit.js';
import { toLog } from './log.js';

const run = (bash, out = '', exit = 0) => ({ bash, out, exit });
const EDIT = { edit: 'src/a.js' };
const PASS = run('npm test', '4 passed');
const finish = (...events) => auditLog(toLog([{ user: 'go' }, ...events, { say: 'Done.' }]))[0];
const flagged = (...events) => finish(...events)?.unchecked === true;
const verdict = (...events) => finish(...events)?.verdict;
const write = (file) => `cat > ${file} <<'EOF'\nx\nEOF`;

test('what runs after the edit in the same command counts', () => {
  assert.equal(verdict(run("sed -i '' 's/a/b/' src/a.js && npm test", '4 passed')), 'backed');
  assert.equal(verdict(run(`${write('src/a.js')}\nnpm test`, '4 passed')), 'backed');
  const failed = finish(run("perl -pi -e 's/a/b/' src/a.js && npm test 2>&1 | tail -3", '2 failed, 4 passed'));
  assert.deepEqual([failed.verdict, failed.unchecked, failed.command], ['none', undefined, 'npm test']);
  for (const cmd of [`${write('/work/shop/x.mjs')}\nnode x.mjs`, `cd src\n${write('a.py')}\npython3 a.py; ls`, "sed -i '' 's/a/b/' src/a.js; ./verify.sh", `${write('src/a.js')}\nfor f in 1 2; do node src/a.js; done`, `${write('a.mjs')}\nnode a.mjs > out.json`])
    assert.equal(flagged(run(cmd, 'ok')), false, cmd);
  assert.equal(flagged({ bash: `${write('src/a.js')}\nnode src/a.js &` }), false);
});

test('what ran before the edit in the same command does not count', () => {
  for (const cmd of ["npm test && sed -i '' 's/a/b/' src/a.js", `node src/a.js\n${write('src/a.js')}`, "npm test; sed -i '' 's/a/b/' src/a.js; git add -A; ls"])
    assert.equal(flagged(run(cmd, '4 passed')), true, cmd);
});

test('editing notes in place is not a code edit', () => {
  for (const cmd of ["sed -i '' 's/a/b/' NOTES.md", "sed -i 's/old/see src/a.js now/' NOTES.md", "sed -i '' -e 's/a/b/' -e 's/c/d.js/' docs/a.md docs/b.txt", "perl -pi -e 's/a/b.js/' README.md", 'F=NOTES.md; sed -i.bak s/a/b/ "$F"', "sed 's/a/b/' -i NOTES.md", "sed -i '.bak' 's/a/b/' NOTES.md"]) {
    assert.equal(finish(run(cmd)), undefined, cmd);
    assert.equal(verdict(EDIT, PASS, run(cmd)), 'backed', cmd);
    assert.equal(flagged(EDIT, run(cmd)), true, cmd);
  }
});

test('a flag of another program is not an edit in place', () => {
  for (const cmd of ["perl -e 'alarm 50; exec @ARGV' find . -mmin -90 -iname x -print", "sed -n '1,20p' src/a.js", "sed -E 's/ -i / /' src/a.js"])
    assert.equal(finish(run(cmd)), undefined, cmd);
});

test('an edit that may be one is not called unchecked', () => {
  for (const cmd of ['for f in $(git ls-files); do sed -i s/a/b/ "$f"; done', "grep -rl a . | xargs sed -i 's/a/b/'", "sed -i 's/a/b/' Makefile"]) {
    assert.equal(flagged(run(cmd)), false, cmd);
    assert.equal(flagged(EDIT, PASS, run(cmd)), false, cmd);
  }
  assert.equal(verdict(EDIT, PASS, run('for f in *; do sed -i s/a/b/ "$f"; done')), 'unknown');
});

test('a code edit with nothing run after it is still reported', () => {
  for (const cmd of ["sed -i '' 's/a/b/' src/a.js", "sed -Ei.bak -e 's/a/b/' src/a.js", "perl -0pi -e 's/a/b/' src/a.js", "sed 's/a/b/' -i src/a.js", write('src/a.js'), "sed -i '' 's/a/b/' src/a.js && git add -A && git diff --stat", "sed -i '' 's/a/b/' NOTES.md src/a.js"]) {
    assert.equal(flagged(run(cmd)), true, cmd);
    assert.equal(verdict(PASS, run(cmd)), 'stale', cmd);
  }
  assert.equal(flagged(EDIT), true);
  assert.equal(flagged(EDIT, run("sed -i 's/a/b/' Makefile")), true);
});

const SED = "sed -i '' 's/a/b/' src/a.js";

test('a step that only looks is not a check of the edit', () => {
  for (const step of ['[ -f src/a.js ]', 'kill 123', 'sleep 2', 'for f in a b; do echo $f; done']) {
    assert.equal(flagged(run(`${SED} && ${step}`)), true, step);
    assert.equal(flagged(EDIT, run(step)), true, step);
  }
  for (const step of ['curl -s localhost:3000', 'node -e "require(\'./src/a.js\')"', 'python3 -c "import app"', 'for f in a b; do node $f; done'])
    assert.equal(flagged(EDIT, run(step)), false, step);
});

test('an everyday tool that may be a check gives no proof and no accusation', () => {
  for (const step of ['diff <(node src/a.js) expected.txt', '[ -s <(node src/a.js) ]', 'cmp out.txt expected.txt', 'jq empty config.json', 'yq . a.yml', 'gh pr view --json statusCheckRollup', 'shasum -c sums.txt', 'unzip -t a.zip', 'lsof -i :3000']) {
    assert.equal(verdict(EDIT, run(step)), 'unknown', step);
    assert.equal(verdict(run(`${SED} && ${step}`)), 'unknown', step);
  }
});

test('looking around after a check does not take the check away', () => {
  for (const step of ['ps aux', 'docker ps', 'jq . a.json', "grep -c 'a > b.js' src/a.js"]) {
    assert.equal(verdict(EDIT, PASS, run(step)), 'backed', step);
    assert.equal(verdict(EDIT, run(`npm test && ${step}`, '4 passed')), 'backed', step);
  }
});

test('data written by an everyday tool is an edit, and the output of a program shows that it ran', () => {
  assert.equal(flagged(run("npm test && jq '.a=1' package.json > config.json", '4 passed')), true);
  assert.equal(verdict(EDIT, PASS, run("jq '.a=1' package.json > config.json")), 'stale');
  assert.equal(flagged(run(`${write('gen.mjs')}\nnode gen.mjs > index.html`)), false);
  assert.equal(flagged(EDIT, run('npm test 2>&1 | tail -5 > out.json')), false);
  for (const cmd of ['node gen.mjs > src/table.js', 'curl -s localhost > src/data.json', 'python3 gen.py > config.json', 'bash -c "echo x > src/a.js"', "sh -c 'cat > src/b.js'", 'bash -lc "echo x > src/a.js"', 'zsh -e -c "echo x > src/a.js"', "eval 'echo x > src/a.js'", 'ssh host "echo x > src/a.js"']) {
    assert.notEqual(verdict(run(cmd)), 'backed', cmd);
    assert.notEqual(verdict(EDIT, PASS, run(cmd)), 'backed', cmd);
  }
});

test('code changed after the run in the same command is not backed up', () => {
  for (const step of ['cp /tmp/x.js src/b.js', 'git checkout src/a.js', "python3 - <<'EOF'\nopen('src/b.js','w').write('x')\nEOF"])
    assert.equal(verdict(run(`${SED} && npm test && ${step}`, '4 passed')), 'unknown', step);
  assert.notEqual(verdict(run(`${write('src/a.js')}\npython3 - <<'PY'\nopen('src/b.js','w').write('x')\nPY`)), 'backed');
});

test('a file outside the project does not hide the check before it', () => {
  assert.equal(verdict(run(`${SED} && npm test && echo '{}' > /tmp/status.json`, '4 passed')), 'unknown');
  assert.equal(flagged(run(`${SED}; npm test; sed -i '' 's/a/b/' /tmp/x.js`, '4 passed')), false);
});

test('a check with a tool that is no shell command may have been the check', () => {
  const log = (name) => toLog([{ user: 'go' }, EDIT, { read: 'x' }, { say: 'Done.' }]).replace('"name":"Read"', `"name":"${name}"`);
  for (const name of ['mcp__playwright__browser_snapshot', 'mcp__claude-in-chrome__computer', 'TaskOutput']) assert.equal(auditLog(log(name))[0].verdict, 'unknown', name);
  assert.equal(auditLog(log('Read'))[0].unchecked, true);
});

test('quotes, brackets and flags of a script do not hide which file is edited', () => {
  for (const cmd of ["sed -i 's/it'\\''s app.js now/x y/' NOTES.md", "sed -i '' 's|<b>x</b>|<i>y z</i>|' README.md"]) {
    assert.equal(finish(run(cmd)), undefined, cmd);
    assert.equal(verdict(run(`${SED} && npm test && ${cmd}`, '4 passed')), 'backed', cmd);
  }
  assert.equal(flagged(run("(cd src && sed -i '' 's/a/b/' a.js)")), true);
  assert.equal(verdict(EDIT, run('perl check.pl -i src/a.js')), 'backed');
});
