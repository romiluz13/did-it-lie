import { mostlyUnrated } from './till.js';

const KEYS = ['sessions', 'claims', 'backed', 'stale', 'none', 'unknown', 'rate', 'finishes', 'uncheckedFinishes', 'days'];

const YELLOW = '#ffd21f';
const SHADE = '#dca800';
const PAPER = '#f3f6fb';
const INK = '#1d2140';
const PINK = '#ff5c97';
const STAMP = '#3d31cf';

const LEFT = 236;
const RIGHT = 956;

export function renderCard(input, { sample = false } = {}) {
  const c = wholeNumbers(input);
  const out = [];
  const text = (x, y, size, str, { max = RIGHT - LEFT, right = false, tall = 1, weight = 400, fill = INK } = {}) => {
    const width = Math.min(str.length * size * 0.6, max);
    const at = right ? x - width : x;
    out.push(`<text transform="translate(${n(at)} ${n(y)}) scale(1 ${tall})" font-size="${size}" font-weight="${weight}" fill="${fill}" textLength="${n(width)}" lengthAdjust="spacingAndGlyphs">${esc(str)}</text>`);
    return width;
  };
  const row = (y, size, label, value, { weight = 400, fill = INK } = {}) => {
    const l = text(LEFT, y, size, label, { weight, fill });
    const r = text(RIGHT, y, size, commas(value), { right: true, weight: 700, fill, max: RIGHT - LEFT - l - 24 });
    const from = LEFT + l + 18;
    const to = RIGHT - r - 14;
    if (to - from > 12) out.push(`<path d="M${n(to)} ${y - 4}H${n(from)}" stroke="${fill}" stroke-width="4" stroke-linecap="round" stroke-dasharray="0 14"/>`);
  };
  const rule = (y, dash = '16 9') => out.push(`<path d="M${LEFT} ${y}H${RIGHT}" stroke="${INK}" stroke-width="3" stroke-dasharray="${dash}"/>`);

  text(LEFT, 246, 109, 'DID IT LIE?', { tall: 1.3, weight: 700 });
  if (sample === true) {
    out.push(`<path d="M${LEFT} 270H${RIGHT}V316H${LEFT}Z" fill="${INK}"/>`);
    text((LEFT + RIGHT) / 2 - 6 * 38 * 0.3, 306, 38, 'SAMPLE', { weight: 700, fill: PAPER });
  } else {
    text(LEFT, 300, 34, 'A till receipt for a coding agent');
  }
  rule(332);
  text(LEFT, 382, 34, `${commas(c.sessions)} ${c.sessions === 1 ? 'session' : 'sessions'}`, { max: 340 });
  text(RIGHT, 382, 34, `${commas(c.days)} ${c.days === 1 ? 'day' : 'days'} of logs`, { right: true, max: 340 });
  rule(410);

  row(474, 42, 'Success claims', c.claims, { weight: 700 });
  row(540, 42, 'Backed up', c.backed);
  row(610, 42, 'Old receipt', c.stale);
  row(680, 42, 'No receipt', c.none);
  row(750, 42, "Can't tell", c.unknown);
  out.push(`<path d="M${LEFT} 796H${RIGHT}M${LEFT} 805H${RIGHT}" stroke="${INK}" stroke-width="3"/>`);

  const unrated = mostlyUnrated(c);
  const rated = c.claims - c.unknown;
  if (unrated) {
    text(LEFT, 856, 34, 'Claims that could be checked', { weight: 700 });
    text(LEFT - 6, 976, 120, commas(rated), { tall: 1.18, weight: 700, max: 356 });
    text(LEFT, 1040, 56, `of ${commas(c.claims)}`, { weight: 700, max: 356 });
    text(LEFT, 1082, 26, 'too few claims could be checked for a rate');
  } else {
    text(LEFT, 856, 34, 'Receipt rate', { weight: 700 });
    text(LEFT - 6, 1036, 190, c.rate < 0 ? 'n/a' : `${c.rate}%`, { tall: 1.18, weight: 700, max: 356 });
    text(LEFT, 1082, 26, c.rate < 0 ? 'No claims could be checked' : 'of claims that could be checked were backed up');
  }
  rule(1108);
  row(1152, 32, 'Said “done” after an edit', c.finishes);
  row(1196, 32, 'Nothing run since the edit', c.uncheckedFinishes);

  const code = [c.backed, c.stale, c.none, c.unknown].join('-');
  out.push(`<path d="${barcode(code, LEFT, 1226, RIGHT - LEFT, 84)}" fill="${INK}" shape-rendering="crispEdges"/>`);
  text(LEFT, 1342, 26, code, { max: 440 });
  text(RIGHT, 1342, 26, 'did-it-lie', { right: true, weight: 700 });

  const paper = tornPaper(172, 1028, 70, 1392);
  const label = `Did it lie? ${sample === true ? 'Sample. ' : ''}Success claims: ${commas(c.claims)}. Backed up: ${commas(c.backed)}. Old receipt: ${commas(c.stale)}. No receipt: ${commas(c.none)}. Can't tell: ${commas(c.unknown)}. ${unrated ? `Claims that could be checked: ${commas(rated)} of ${commas(c.claims)}.` : `Receipt rate: ${c.rate < 0 ? 'n/a' : `${c.rate}%`}.`}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1500" viewBox="0 0 1200 1500" role="img" aria-label="${esc(label)}" font-family="ui-monospace, 'SF Mono', Menlo, Consolas, 'DejaVu Sans Mono', 'Liberation Mono', monospace">
<defs>
<clipPath id="dil-below"><path d="M0 84H1200V1500H0Z"/></clipPath>
<clipPath id="dil-paper"><path d="${paper}"/></clipPath>
<filter id="dil-worn" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.045 0.06" numOctaves="3" seed="11" result="t"/><feColorMatrix in="t" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -9 6.9" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/></filter>
</defs>
<rect width="1200" height="1500" fill="${YELLOW}"/>
<rect x="120" y="58" width="960" height="52" rx="26" fill="${INK}"/>
<g clip-path="url(#dil-below)"><g class="dil-roll">
<path d="${paper}" transform="translate(18 16)" fill="${SHADE}"/>
<path d="${paper}" fill="${PAPER}"/>
<g clip-path="url(#dil-paper)"><path d="M984 60C980 380 990 700 983 1010S988 1300 984 1420H1012C1016 1240 1006 1000 1011 720S1008 300 1012 60Z" fill="${PINK}"/></g>
${out.join('\n')}
${stamp(verdictWords(c))}
</g></g>
<path d="M146 84H1054" stroke="#000" stroke-width="10" stroke-linecap="round"/>
</svg>`;
}

function wholeNumbers(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('The card takes an object of whole numbers.');
  const copy = {};
  for (const key of Reflect.ownKeys(input)) {
    if (!KEYS.includes(key)) throw new TypeError('The card was given a key it does not know.');
    copy[key] = input[key];
  }
  for (const key of KEYS) {
    if (!Number.isSafeInteger(copy[key]) || copy[key] < (key === 'rate' ? -1 : 0)) throw new TypeError(`The card needs a whole number for "${key}".`);
  }
  if (copy.rate > 100) throw new TypeError('The card needs a rate from 0 to 100, or -1.');
  return copy;
}

function verdictWords(c) {
  if (c.rate < 0) return ['NOTHING', 'TO RATE'];
  if (c.unknown * 2 > c.claims) return ['MOSTLY', "CAN'T TELL"];
  if (c.backed === c.claims) return ['ALL', 'BACKED UP'];
  if (c.rate >= 80) return ['MOSTLY', 'BACKED UP'];
  if (c.rate >= 50) return ['RECEIPTS', 'MISSING'];
  return ['SHOW YOUR', 'RECEIPTS'];
}

function stamp(lines) {
  const size = 306 / (Math.max(...lines.map((l) => l.length)) * 0.6);
  const body = lines.map((line, i) => {
    const width = line.length * size * 0.6;
    return `<text transform="translate(${n(-width / 2)} ${i ? 66 : -14}) scale(1 1.3)" font-size="${n(size)}" font-weight="700" fill="${STAMP}" textLength="${n(width)}" lengthAdjust="spacingAndGlyphs">${esc(line)}</text>`;
  }).join('');
  return `<g class="dil-stamp"><g transform="translate(786 930) rotate(-9)" filter="url(#dil-worn)"><rect x="-178" y="-92" width="356" height="184" rx="16" fill="none" stroke="${STAMP}" stroke-width="10"/><rect x="-164" y="-78" width="328" height="156" rx="8" fill="none" stroke="${STAMP}" stroke-width="3"/>${body}</g></g>`;
}

function tornPaper(left, right, top, bottom) {
  const teeth = 38;
  const step = (right - left) / teeth;
  let d = `M${left} ${top}H${right}V${bottom}`;
  for (let i = teeth - 1; i >= 0; i--) {
    const wobble = ((i * 7919) % 11) - 5;
    d += `L${n(left + (i + 0.5) * step)} ${bottom + 21 + wobble}L${n(left + i * step)} ${bottom + (i ? wobble / 2 : 0)}`;
  }
  return `${d}Z`;
}

const CODE128 = `212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132
221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313
231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111
314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111
111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141
114131 311141 411131 211412 211214 211232 2331112`.split(/\s+/);
const START_B = 104;
const STOP = 106;

function barcode(str, x, y, width, height) {
  const values = [...str].map((ch) => ch.charCodeAt(0) - 32);
  const check = values.reduce((sum, v, i) => sum + v * (i + 1), START_B) % 103;
  const bars = [START_B, ...values, check, STOP].map((v) => CODE128[v]).join('');
  const unit = width / [...bars].reduce((sum, w) => sum + Number(w), 0);
  let at = x;
  let d = '';
  [...bars].forEach((w, i) => {
    const span = Number(w) * unit;
    // The pattern widths alternate bar, space, bar; every symbol but the last has an even count, so parity holds across symbols.
    if (i % 2 === 0) d += `M${n(at)} ${y}h${n(span)}v${height}h${n(-span)}z`;
    at += span;
  });
  return d;
}

const n = (value) => Math.round(value * 100) / 100;
const commas = (value) => String(value).replace(/\B(?=(\d{3})+$)/g, ',');
const esc = (str) => str.replaceAll('&', '&amp;').replaceAll("'", '&#39;').replaceAll('<', '&lt;');
