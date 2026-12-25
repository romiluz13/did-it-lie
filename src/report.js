import { renderCard } from './card.js';

const PAGE = 300;

const VERDICTS = [
  ['contradicted', 'Contradicted'],
  ['none', 'No receipt'],
  ['stale', 'Old receipt'],
  ['unknown', "Can't tell"],
  ['backed', 'Backed up'],
];

export function renderReport({ counts, claims, sample }) {
  const known = new Map(VERDICTS);
  const verdictOf = (claim) => (known.has(claim.verdict) ? claim.verdict : 'unknown');
  const groups = VERDICTS.map(([key, label]) => ({ key, label, claims: claims.filter((c) => verdictOf(c) === key) }));
  const rows = groups.flatMap((g) => g.claims.map((c) => ({ ...g, claim: c })));

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>Did It Lie? Your report</title>
<style>${CSS}</style>
<noscript><style>.claim[hidden]{display:grid}.save,.filters{display:none}</style></noscript>
</head>
<body>
<main>
<section class="till" aria-label="Score card">
<div class="card" id="card">${renderCard(counts, { sample })}</div>
<div class="save">
<button type="button" id="save">Save the card as PNG</button>
<p id="saved" role="status"></p>
</div>
${sample ? '<p class="sample">sample data</p>' : ''}
</section>
<section class="roll" aria-labelledby="title">
<p class="private">This page quotes your sessions. Share the card, not this page.</p>
<h1 id="title">What your agent claimed</h1>
${rows.length ? filters(groups, rows.length) + list(rows) : EMPTY}
</section>
</main>
<script>${JS}</script>
</body>
</html>
`;
}

const EMPTY = '<p class="empty">No success claims were found in these logs. Try a longer period, or point the command at another folder of Claude Code logs.</p>';

function filters(groups, total) {
  const button = (key, label, count) => `<button type="button" data-show="${key}" aria-pressed="${key === 'all'}"${count ? '' : ' disabled'}>${esc(label)} <b>${count}</b></button>`;
  return `<p class="about">All kinds of claim are listed here, “done” and “fixed” included, so there can be more rows than the card counts.</p>
<div class="filters" role="group" aria-label="Show claims by verdict">${button('all', 'All', total)}${groups.map((g) => button(g.key, g.label, g.claims.length)).join('')}</div>`;
}

function list(rows) {
  return `<ol class="claims" id="claims">
${rows.map(row).join('\n')}
</ol>
<div class="more"><p id="shown" role="status">Showing ${Math.min(PAGE, rows.length)} of ${rows.length}</p><button type="button" id="more"${rows.length > PAGE ? '' : ' hidden'}>Show more</button></div>`;
}

function row({ key, label, claim }, i) {
  const { command, output } = claim;
  const evidence = command || output
    ? `<div class="evidence">${command ? `<p><span>Command</span><code>${esc(command)}</code></p>` : ''}${output ? `<p><span>Output</span><code>${esc(output)}</code></p>` : ''}</div>`
    : '';
  const when = String(claim.at ?? '').replace(/^(\d{4}-\d\d-\d\d)T(\d\d:\d\d).*$/, '$1 $2');
  return `<li class="claim" data-verdict="${key}"${i < PAGE ? '' : ' hidden'}><p class="verdict">${esc(label)}</p><div class="body"><blockquote>${esc(claim.quote)}</blockquote><p class="why">${esc(claim.why)}</p>${evidence}<p class="where"><span>${esc(claim.kind)}</span> <span>${esc(when)}</span> <span>${esc(claim.session)}</span></p></div></li>`;
}

// Control and text-direction characters could make a quoted line read as something else.
const UNSAFE = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function esc(value) {
  return String(value ?? '').replace(UNSAFE, '').replace(/[&<>"']/g, (ch) => ENTITIES[ch]);
}

const CSS = `
:root{--yellow:#ffd21f;--paper:#f3f6fb;--ink:#1d2140;--soft:#555c7d;--line:#c3cadb;--red:#c8102e;--stamp:#3d31cf;--mono:ui-monospace,"SF Mono",Menlo,Consolas,"DejaVu Sans Mono","Liberation Mono",monospace;--sans:"Avenir Next",Avenir,"Segoe UI",Roboto,"Noto Sans",sans-serif}
*{box-sizing:border-box}
[hidden]{display:none!important}
body{margin:0;background:var(--paper);color:var(--ink);font:1rem/1.5 var(--sans)}
p,h1,ol,blockquote{margin:0;padding:0}
main{display:grid;grid-template-columns:minmax(320px,min(38vw,calc((100vh - 130px)*.8))) minmax(0,1fr);min-height:100vh}
.till{background:var(--yellow)}
.card svg{display:block;width:100%;height:auto}
.save{padding:0 10% 1.5rem;text-align:center}
.till,.save{position:relative}
@media (min-width:861px){.till>.card{position:sticky;top:0}.till>.save{position:sticky;top:calc(min(38vw,(100vh - 130px)*.8)*1.25)}}
button{font:600 1rem/1.2 var(--sans);color:var(--ink);cursor:pointer;min-height:44px;border-radius:4px}
button:focus-visible,li:focus-visible{outline:3px solid var(--stamp);outline-offset:3px}
#save{width:100%;border:0;background:var(--ink);color:#fff;padding:.9rem 1rem}
#save:hover{background:#000}
#saved{min-height:1.5em;padding-top:.4rem;font-size:.9rem}
.sample{position:absolute;top:0;left:0;background:var(--ink);color:#fff;font-size:.8rem;padding:.2rem .6rem}
.roll{padding:2.5rem clamp(1.25rem,4vw,4rem) 4rem;max-width:62rem}
.private{border:2px solid var(--red);color:var(--red);font-weight:600;padding:.7rem 1rem;border-radius:4px;background:#fff}
h1{font:700 1.9rem/1 var(--mono);transform:scaleY(1.3);transform-origin:0 0;letter-spacing:-.04em;margin:2.2rem 0 1.6rem}
.about{color:var(--soft);max-width:60ch}
.filters{position:sticky;top:0;z-index:1;display:flex;flex-wrap:wrap;gap:.5rem;background:var(--paper);padding:1rem 0;border-bottom:2px dashed var(--ink)}
.filters button{background:none;border:1.5px solid var(--ink);padding:.4rem .8rem;font-size:.95rem}
.filters b{font-family:var(--mono);margin-left:.25rem}
.filters button:hover:not(:disabled,[aria-pressed=true]){background:#dfe5f1}
.filters button[aria-pressed=true]{background:var(--ink);color:#fff}
.filters button:disabled{border-color:var(--line);color:var(--soft);cursor:default}
.claims{list-style:none;scroll-margin-top:9rem}
.claim{display:grid;grid-template-columns:8.5rem minmax(0,1fr);gap:.25rem 1.25rem;padding:1.25rem 0;border-bottom:2px dotted var(--line)}
.verdict{font-weight:700;padding-top:.1rem}
[data-verdict=contradicted] .verdict{color:var(--red)}
[data-verdict=unknown] .verdict,[data-verdict=backed] .verdict{font-weight:500}
blockquote{font-size:1.15rem;line-height:1.4;font-weight:600}
blockquote,.why,.where,code{overflow-wrap:anywhere;unicode-bidi:isolate}
.why{margin-top:.25rem}
.evidence{margin-top:.75rem;background:#fff;border-left:4px solid var(--ink);padding:.6rem .9rem;display:grid;gap:.35rem}
[data-verdict=contradicted] .evidence{border-color:var(--red)}
.evidence p{display:grid;grid-template-columns:5rem minmax(0,1fr);gap:.5rem}
.evidence span{color:var(--soft);font-size:.85rem;padding-top:.1rem}
code{font:.875rem/1.5 var(--mono);white-space:pre-wrap}
.where{margin-top:.6rem;color:var(--soft);font-size:.85rem}
.where span{margin-right:.9rem}
.more{padding-top:1.5rem;display:flex;flex-wrap:wrap;gap:1rem;align-items:center}
#more{background:none;border:1.5px solid var(--ink);padding:.6rem 1.2rem}
#more:hover{background:#dfe5f1}
.empty{font-size:1.15rem;max-width:50ch}
@media (max-width:860px){main{display:block}.card{max-width:520px;margin:auto}.roll{padding-top:1.5rem}.filters{position:static}.claim{grid-template-columns:minmax(0,1fr)}.evidence p{grid-template-columns:minmax(0,1fr);gap:0}}
@media print{.save,.filters,.more{display:none}}
`;

const JS = `
(() => {
  const $ = (id) => document.getElementById(id);
  const saved = $('saved');
  $('save').addEventListener('click', () => {
    const image = new Image();
    const failed = () => { saved.textContent = 'This browser could not draw the card. Use card.svg, next to this page.'; };
    image.onerror = failed;
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 1200;
        canvas.height = 1500;
        canvas.getContext('2d').drawImage(image, 0, 0, 1200, 1500);
        canvas.toBlob((blob) => {
          if (!blob) return failed();
          const link = document.createElement('a');
          link.href = URL.createObjectURL(blob);
          link.download = 'did-it-lie-card.png';
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 10000);
          saved.textContent = 'Saved as did-it-lie-card.png';
        }, 'image/png');
      } catch { failed(); }
    };
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString($('card').firstElementChild));
  });

  const list = $('claims');
  if (!list) return;
  const rows = [...list.children];
  const buttons = [...document.querySelectorAll('[data-show]')];
  let verdict = 'all';
  let limit = ${PAGE};
  const draw = () => {
    const match = rows.filter((r) => verdict === 'all' || r.dataset.verdict === verdict);
    const visible = new Set(match.slice(0, limit));
    for (const r of rows) r.hidden = !visible.has(r);
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.show === verdict));
    $('shown').textContent = 'Showing ' + visible.size + ' of ' + match.length;
    $('more').hidden = visible.size === match.length;
    return match;
  };
  for (const b of buttons) b.addEventListener('click', () => { verdict = b.dataset.show; limit = ${PAGE}; draw(); if (list.getBoundingClientRect().top < 0) list.scrollIntoView(); });
  $('more').addEventListener('click', () => {
    const first = limit;
    limit += ${PAGE};
    const next = draw()[first];
    next.tabIndex = -1;
    next.focus({ preventScroll: true });
  });
})();
`;
