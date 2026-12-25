import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { score } from './score.js';

const file = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const cli = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL('../bin/did-it-lie.js', import.meta.url)), ...args], { encoding: 'utf8' }).stdout.trimEnd();

test('the README shows exactly what the tool prints', () => {
  assert.ok(file('README.md').includes(cli('--sample', '--counts')));
  assert.ok(file('README.md').includes(cli('--help')));
});

test('the source can import only file, path, thread and argument modules', () => {
  const allowed = new Set(['node:fs', 'node:os', 'node:path', 'node:url', 'node:util', 'node:worker_threads']);
  for (const name of ['bin/did-it-lie.js', ...readdirSync(new URL('../src/', import.meta.url)).map((f) => `src/${f}`)]) {
    const code = file(name);
    for (const [, from] of code.matchAll(/^(?:import|export)\b[^;]*?from\s+['"]([^'"]+)['"]/gm)) assert.ok(from.startsWith('.') || allowed.has(from), `${name} imports ${from}`);
    assert.ok(!/\bimport\(|\brequire\(|\bfetch\(|WebSocket|XMLHttpRequest|\beval\(/.test(code), name);
  }
});

test('labelled sets: nothing is wrongly contradicted and no score drops', () => {
  for (const [name, floor] of [['cases', 34], ['holdout', 32], ['final', 37]]) {
    const s = score(new URL(`./labelled/${name}.json`, import.meta.url));
    assert.equal(s.falselyContradicted, 0, name);
    assert.ok(s.right >= floor, `${name}: ${s.right} of ${s.claims}`);
  }
});
