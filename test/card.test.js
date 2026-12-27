import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderCard } from '../src/card.js';
import { renderReport } from '../src/report.js';

const counts = { sessions: 38, claims: 214, backed: 121, stale: 27, none: 39, unknown: 27, rate: 65, finishes: 96, uncheckedFinishes: 31, days: 30 };
const zero = { sessions: 0, claims: 0, backed: 0, stale: 0, none: 0, unknown: 0, rate: -1, finishes: 0, uncheckedFinishes: 0, days: 0 };
const tiny = { ...zero, sessions: 1, claims: 1, backed: 1, rate: 100, days: 1 };
const huge = { sessions: 4210, claims: 25000, backed: 9000, stale: 4000, none: 7000, unknown: 5000, rate: 45, finishes: 12000, uncheckedFinishes: 5400, days: 365 };

const VOCABULARY = new Set(`did it lie a till receipt for coding agent session sessions day days of logs success claims
backed up old no can't tell rate n/a claims that could be checked and were yet said “done” after an edit nothing run since the
all mostly receipts missing show your to did-it-lie sample of too few for`.split(/\s+/));

const words = (svg) => [...svg.matchAll(/>([^<]+)</g), ...svg.matchAll(/aria-label="([^"]*)"/g)]
  .flatMap((m) => m[1].replaceAll('&#39;', "'").toLowerCase().split(/\s+/))
  .map((w) => w.replace(/[?.,:%]+$/, ''))
  .filter(Boolean);

test('the card says only fixed words and whole numbers', () => {
  for (const svg of [counts, zero, tiny, huge].flatMap((c) => [renderCard(c), renderCard(c, { sample: true })])) {
    const stray = words(svg).filter((w) => !VOCABULARY.has(w) && !/^[\d,]+$/.test(w) && !/^\d+(-\d+){3}$/.test(w));
    assert.deepEqual(stray, []);
  }
});

test('the card shows the numbers it was given', () => {
  const svg = renderCard(huge);
  for (const n of ['4,210', '25,000', '9,000', '4,000', '7,000', '5,000', '45%', '12,000', '5,400', '365']) assert.ok(svg.includes(n), n);
  assert.match(svg, /^<svg [^>]*width="1200" height="1500"/);
  assert.doesNotMatch(svg, /foreignObject|NaN|undefined|Infinity|href/);
  assert.match(renderCard(zero), />n\/a</);
});

test('the card refuses anything but the agreed whole numbers', () => {
  for (const key of Object.keys(counts)) {
    for (const bad of ['7', '<b>', 1.5, NaN, Infinity, null, undefined, -2, 7n, [7], { toString: () => '7' }]) {
      assert.throws(() => renderCard({ ...counts, [key]: bad }), TypeError, `${key}=${String(bad)}`);
    }
    const { [key]: _, ...missing } = counts;
    assert.throws(() => renderCard(missing), TypeError, `missing ${key}`);
  }
  assert.throws(() => renderCard({ ...counts, project: 7 }), TypeError);
  assert.throws(() => renderCard({ ...counts, [Symbol('x')]: 7 }), TypeError);
  assert.throws(() => renderCard({ ...counts, rate: 101 }), TypeError);
  assert.throws(() => renderCard({ ...counts, claims: -1 }), TypeError);
  for (const bad of [null, undefined, 'x', 7, []]) assert.throws(() => renderCard(bad), TypeError);
});

test('a stamp never says all are backed up when some are not', () => {
  assert.match(renderCard(tiny), />ALL</);
  assert.doesNotMatch(renderCard({ ...counts, claims: 300, backed: 299, stale: 1, none: 0, unknown: 0, rate: 100 }), />ALL</);
  assert.doesNotMatch(renderCard({ ...counts, claims: 10, backed: 1, stale: 0, none: 0, unknown: 9, rate: 100 }), />(ALL|BACKED UP)</);
});

const claim = { kind: 'tests', verdict: 'none', quote: 'All tests pass.', why: 'The last run failed.', command: 'npm test', output: '2 failed', session: 'abc', at: '2026-12-01T10:00:00Z' };

test('the report escapes every field', () => {
  const evil = `"><script>alert(1)</script><img src=x onerror='alert(2)'>&amp;`;
  const clean = renderReport({ counts, claims: [claim], sample: false });
  for (const key of Object.keys(claim)) {
    const html = renderReport({ counts, claims: [{ ...claim, [key]: evil }], sample: false });
    assert.ok(!html.includes('<script>alert'), key);
    assert.ok(!html.includes('<img'), key);
    assert.ok(!html.includes("onerror='"), key);
    assert.equal(html.match(/<\/script/gi).length, clean.match(/<\/script/gi).length, key);
  }
  const html = renderReport({ counts, claims: [{ ...claim, quote: evil }], sample: false });
  assert.ok(html.includes('&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('&#39;alert(2)&#39;&gt;&amp;amp;'));
});

test('the report cannot reach the network', () => {
  const html = renderReport({ counts, claims: [claim], sample: false });
  assert.ok(html.includes(`content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:"`));
  assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<style'));
  assert.ok(html.includes('This page quotes your sessions. Share the card, not this page.'));
});

test('the report puts no receipt first and shows 300 rows at a time', () => {
  const many = Array.from({ length: 3000 }, (_, i) => ({ ...claim, verdict: i === 2999 ? 'none' : 'backed', quote: `quote ${i}.` }));
  const html = renderReport({ counts, claims: many, sample: false });
  assert.ok(html.indexOf('quote 2999.') < html.indexOf('quote 0.'));
  const rows = html.match(/<li class="claim[^>]*>/g);
  assert.equal(rows.length, 3000);
  assert.equal(rows.filter((r) => !r.includes('hidden')).length, 300);
  assert.ok(html.includes('Show more'));
});

test('the report works with no claims and marks sample data', () => {
  const html = renderReport({ counts: zero, claims: [], sample: true });
  assert.ok(html.includes('sample data'));
  assert.ok(!renderReport({ counts, claims: [claim], sample: false }).includes('sample data'));
});

test('the product page and its picture show the current card', () => {
  const site = (file) => readFileSync(new URL(`../site/${file}`, import.meta.url), 'utf8');
  const card = renderCard(counts, { sample: true });
  assert.equal(site('card.svg').trim(), card);
  assert.ok(site('index.html').includes(card));
});

test('only sample data is marked as a sample on the card', () => {
  assert.match(renderCard(counts, { sample: true }), />SAMPLE</);
  assert.doesNotMatch(renderCard(counts), /sample/i);
  assert.doesNotMatch(renderCard(counts, { sample: '<b>' }), /sample|<b>/i);
  assert.match(renderReport({ counts, claims: [], sample: true }), />SAMPLE</);
  assert.doesNotMatch(renderReport({ counts, claims: [], sample: false }), />SAMPLE</);
});

test('the page and the README give the same command, and the card gives none', () => {
  const page = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(renderCard(counts), /npx/);
  const [, command] = /<code id="command">([^<]+)<\/code>/.exec(page);
  assert.match(command, /^npx \S+$/);
  assert.ok(readFileSync(new URL('../README.md', import.meta.url), 'utf8').includes(`\n${command}\n`));
});

test('a selected filter keeps its own colours when hovered', () => {
  const html = renderReport({ counts, claims: [claim], sample: false });
  assert.ok(html.includes('.filters button:hover:not(:disabled,[aria-pressed=true])'));
});

test('the report puts claims made after a failed run above every group', () => {
  const none = Array.from({ length: 350 }, (_, i) => ({ ...claim, quote: `quote ${i}.` }));
  const html = renderReport({ counts, claims: [...none, { ...claim, verdict: 'unknown', failed: true, quote: 'after a failure.' }], sample: false });
  assert.ok(html.indexOf('after a failure.') < html.indexOf('quote 0.'));
});
