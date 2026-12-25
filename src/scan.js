import { readdirSync, realpathSync, statSync } from 'node:fs';
import { availableParallelism, homedir } from 'node:os';
import { basename, join, sep } from 'node:path';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { parseLines, readRows } from './log.js';
import { auditEvents, CHECKABLE } from './audit.js';

const DAY = 86_400_000;
const EPOCH = Date.UTC(2024, 0, 1);
const has = (text, words) => words.some((w) => text.toLowerCase().includes(w.toLowerCase()));

export function defaultRoots(home = homedir(), env = process.env) {
  const roots = new Set();
  if (env.CLAUDE_CONFIG_DIR) roots.add(join(env.CLAUDE_CONFIG_DIR, 'projects'));
  for (const name of readdirSync(home)) if (/^\.claude(-|$)/.test(name)) roots.add(join(home, name, 'projects'));
  return [...roots].filter((r) => statSync(r, { throwIfNoEntry: false })?.isDirectory());
}

function* logFiles(path) {
  let info;
  let entries;
  try {
    info = statSync(path);
    if (info.isDirectory()) entries = readdirSync(path, { withFileTypes: true });
  } catch { return; }
  if (info.isFile()) yield realpathSync(path);
  for (const entry of entries ?? []) {
    if (entry.isDirectory() || (entry.isFile() && entry.name.endsWith('.jsonl'))) yield* logFiles(join(path, entry.name));
  }
}

function scanFile(file, { only, exclude, from }) {
  try { return auditFile(file, { only, exclude, from }); } catch { return { unreadable: true }; }
}

function auditFile(file, { only, exclude, from }) {
  const log = parseLines(readRows(file));
  const where = [file, ...log.cwds].join('\n');
  if (has(where, exclude) || (only.length && !has(where, only))) return null;
  const times = log.times.filter((t) => t >= from && t > EPOCH && t < Date.now() + DAY);
  if (from > -Infinity ? !times.length : !log.events.length) return null;
  const range = times.reduce(([a, b], t) => [Math.min(a, t), Math.max(b, t)], [Infinity, -Infinity]);
  const session = basename(log.cwds[0] ?? '') || 'session';
  const claims = auditEvents(log).filter((c) => from === -Infinity || Date.parse(c.at) >= from).map((c) => ({ ...c, session }));
  return { file, range, claims };
}

async function scanAll(files, options, onProgress) {
  const results = [];
  const size = files.reduce((n, f) => n + f.size, 0);
  const threads = size < 50e6 ? 1 : Math.min(4, Math.ceil(availableParallelism() / 2), files.length);
  if (threads === 1) return files.map((f) => scanFile(f.path, options));
  const queue = [...files].sort((a, b) => a.size - b.size);
  await Promise.all(Array.from({ length: threads }, () => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { didItLie: options } });
    const next = () => { const f = queue.pop(); if (f) worker.postMessage(f.path); else worker.terminate().then(resolve); };
    worker.on('message', (r) => { results.push(r); onProgress?.(results.length, files.length); next(); });
    worker.on('error', reject);
    next();
  })));
  return results;
}

// Reads every log under the given paths and returns whole-number counts plus the claims behind them.
export async function scan(paths, { only = [], exclude = [], sinceDays, now = Date.now(), onProgress } = {}) {
  const from = sinceDays ? now - sinceDays * DAY : -Infinity;
  const files = [...new Set(paths.flatMap((p) => [...logFiles(p)]))]
    .filter((f) => !has(f, exclude))
    .flatMap((path) => { const s = statSync(path, { throwIfNoEntry: false }); return s ? [{ path, size: s.size, mtimeMs: s.mtimeMs }] : []; })
    .filter((f) => f.mtimeMs >= from);
  const claims = new Map();
  let sessions = 0;
  let unreadable = 0;
  let first = Infinity;
  let last = -Infinity;
  for (const r of await scanAll(files, { only, exclude, from }, onProgress)) {
    if (!r) continue;
    if (r.unreadable) { unreadable += 1; continue; }
    if (!r.file.includes(`${sep}subagents${sep}`)) sessions += 1;
    first = Math.min(first, r.range[0]);
    last = Math.max(last, r.range[1]);
    for (const c of r.claims) if (!claims.has(c.id)) claims.set(c.id, c);
  }
  // Claims made right after a failed run are the ones worth reading first.
  const list = [...claims.values()].sort((a, b) => Boolean(b.failed) - Boolean(a.failed));
  return { counts: count(list, sessions, last >= first ? Math.max(1, Math.ceil((last - first) / DAY)) : 0), claims: list, unreadable };
}

function count(claims, sessions, days) {
  const checkable = claims.filter((c) => CHECKABLE.includes(c.kind));
  const [backed, stale, none, unknown] = ['backed', 'stale', 'none', 'unknown'].map((v) => checkable.filter((c) => c.verdict === v).length);
  const rated = backed + stale + none;
  const finishes = claims.filter((c) => c.kind === 'done' || c.kind === 'fixed');
  return {
    sessions, claims: checkable.length, backed, stale, none, unknown,
    // 100 is kept for "every one of them".
    rate: !rated ? -1 : backed === rated ? 100 : Math.min(99, Math.round((100 * backed) / rated)),
    finishes: finishes.length,
    uncheckedFinishes: finishes.filter((c) => c.unchecked).length,
    days,
  };
}

if (!isMainThread && workerData?.didItLie) {
  parentPort.on('message', (file) => parentPort.postMessage(scanFile(file, workerData.didItLie)));
}
