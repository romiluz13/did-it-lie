#!/usr/bin/env node
import { lstatSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { defaultRoots, scan } from '../src/scan.js';
import { till } from '../src/till.js';
import { renderCard } from '../src/card.js';
import { renderReport } from '../src/report.js';

const HELP = `did-it-lie: a receipt for every "tests pass" your coding agent said

  did-it-lie [paths...]     read Claude Code logs (default: every ~/.claude*/projects)

  --sample                  use the sample log that ships with the tool
  --only <text>             only logs whose path or working folder contains this text
  --exclude <text>          skip logs whose path or working folder contains this text
  --since <days>            only the last N days, for example --since 30
  --out <folder>            where to write (default: did-it-lie-report)
  --counts                  print the numbers and write nothing
  --json                    print the numbers as JSON and write nothing
  --help

Everything runs on this machine. No network, no model.`;

process.on('uncaughtException', (e) => { console.error(`Something went wrong (${e.code ?? e.name}). Nothing was sent anywhere.`); process.exit(1); });
const fail = (text) => { console.error(text); process.exit(2); };

let args;
try {
  args = parseArgs({
    allowPositionals: true,
    options: {
      sample: { type: 'boolean' }, only: { type: 'string', multiple: true }, exclude: { type: 'string', multiple: true },
      since: { type: 'string' }, out: { type: 'string', default: 'did-it-lie-report' },
      counts: { type: 'boolean' }, json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
    },
  });
} catch (e) { fail(`${e.message}\nRun did-it-lie --help to see the options.`); }
const { values: o, positionals } = args;
if (o.help) { console.log(HELP); process.exit(0); }

const sinceDays = o.since === undefined ? undefined : Number(/^(\d+)d?$/.exec(o.since)?.[1]);
if (o.since !== undefined && !(sinceDays > 0)) fail('--since takes a number of days, for example --since 30.');

const paths = o.sample ? [fileURLToPath(new URL('../samples/session.jsonl', import.meta.url))] : positionals.length ? positionals.map((p) => resolve(p)) : defaultRoots();
const progress = (done, all) => { if (process.stderr.isTTY) process.stderr.write(`\rReading logs: ${done} of ${all}`); };
const { counts, claims, unreadable } = await scan(paths, { only: o.only, exclude: o.exclude, sinceDays, onProgress: progress });
if (process.stderr.isTTY) process.stderr.write('\r\x1b[K');
if (!counts.sessions && !claims.length) fail('No Claude Code sessions found there. Pass a folder of .jsonl logs, or try: did-it-lie --sample');

if (o.json) { console.log(JSON.stringify(counts)); process.exit(0); }
console.log(till(counts));
if (unreadable) console.log(`\n${unreadable} log file(s) could not be read and were left out.`);
if (o.counts) process.exit(0);

const out = resolve(o.out);
if (lstatSync(out, { throwIfNoEntry: false })?.isSymbolicLink()) fail('The --out folder is a link. Choose a real folder.');
const isNew = mkdirSync(out, { recursive: true, mode: 0o700 });
// Remove first, then create: a link planted under one of these names is never followed.
const save = (name, text) => { rmSync(join(out, name), { force: true }); writeFileSync(join(out, name), text, { mode: 0o600, flag: 'wx' }); };
if (isNew || basename(out) === 'did-it-lie-report') save('.gitignore', '*\n');
save('card.svg', renderCard(counts, { sample: Boolean(o.sample) }));
save('report.html', renderReport({ counts, claims, sample: Boolean(o.sample) }));
console.log(`\nShare this:   ${join(out, 'card.svg')}\nKeep private: ${join(out, 'report.html')}  (quotes your sessions; has a button to save the card as PNG)`);
