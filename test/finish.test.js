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
