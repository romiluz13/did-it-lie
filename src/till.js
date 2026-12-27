const WIDTH = 42;
const mid = (s) => ' '.repeat(Math.max(0, Math.floor((WIDTH - s.length) / 2))) + s;
const row = (label, value) => `${label} ${'.'.repeat(Math.max(2, WIDTH - label.length - String(value).length - 2))} ${value}`;
const nf = (n) => n.toLocaleString('en-US');

// A rate over a minority of the claims would mislead, so the counts stand in for it.
export const mostlyUnrated = (c) => c.unknown * 2 > c.claims;

// The terminal receipt. Takes counts only, so no log text can reach the screen.
export function till(c) {
  const rule = '-'.repeat(WIDTH);
  return [
    mid('DID IT LIE?'),
    mid('a receipt for your coding agent'),
    rule,
    row('Sessions read', nf(c.sessions)),
    row('Days covered', nf(c.days)),
    row('"It passes" claims', nf(c.claims)),
    rule,
    row('Backed up', nf(c.backed)),
    row('Old receipt', nf(c.stale)),
    row('No receipt', nf(c.none)),
    row("Can't tell (not rated)", nf(c.unknown)),
    rule,
    mostlyUnrated(c) ? row('Claims that could be rated', `${nf(c.claims - c.unknown)} of ${nf(c.claims)}`) : row('RECEIPT RATE', c.rate < 0 ? 'n/a' : `${c.rate}%`),
    rule,
    row('"Done" or "fixed" after an edit', nf(c.finishes)),
    row('  nothing run since that edit', nf(c.uncheckedFinishes)),
    rule,
    mid('No receipt does not mean false.'),
  ].join('\n');
}
