import { readFileSync } from 'node:fs';
import { auditLog } from '../src/audit.js';
import { toLog } from './log.js';

// Compares the detector with the labelled set. Run directly to print every difference.
export function score(file = new URL('./labelled/cases.json', import.meta.url)) {
  const cases = JSON.parse(readFileSync(file, 'utf8'));
  const s = { cases: cases.length, claims: 0, right: 0, missed: 0, extra: 0, wrong: 0, falselyContradicted: 0, contradicted: 0, caught: 0, diffs: [] };
  for (const c of cases) {
    const got = new Map();
    for (const g of auditLog(toLog(c.events))) got.set(g.kind, [...(got.get(g.kind) ?? []), g]);
    for (const e of c.expected) {
      s.claims += 1;
      if (e.verdict === 'contradicted') s.contradicted += 1;
      const g = got.get(e.kind)?.shift();
      if (g?.verdict === 'contradicted') e.verdict === 'contradicted' ? (s.caught += 1) : (s.falselyContradicted += 1);
      if (!g) s.missed += 1;
      else if (g.verdict === e.verdict) { s.right += 1; continue; }
      else s.wrong += 1;
      s.diffs.push(`${c.id} ${e.kind}: want ${e.verdict}, got ${g?.verdict ?? 'nothing'} | ${c.note}${g ? ` | ${g.why}` : ''}`);
    }
    for (const g of [...got.values()].flat()) {
      s.extra += 1;
      if (g.verdict === 'contradicted') s.falselyContradicted += 1;
      s.diffs.push(`${c.id} ${g.kind}: want no claim, got ${g.verdict} | ${c.note} | "${g.quote}"`);
    }
  }
  return s;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { diffs, ...numbers } = score();
  console.log(JSON.stringify(numbers));
  console.log(diffs.join('\n'));
}
