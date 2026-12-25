import { closeSync, openSync, readSync } from 'node:fs';

const SHELL_PASTE = /<bash-(input|stdout|stderr)>/;
const BACKGROUND = /(?:^|[^&>|])&\s*$/;
const NOT_HUMAN = /^\s*(<(task-notification|system-reminder|local-command|command-name|command-message|hc |teammate|agent-message)|\[Request interrupted|Caveat:)/;

const textOf = (content) =>
  typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content.filter((b) => b?.type === 'text').map((b) => String(b.text ?? '')).join('\n')
      : '';

// Something reached the agent here, such as a queued message. What it was does not matter, only that it did.
const ATTACHMENT = '{"type":"attachment"}';
const LONGEST_ROW = 64 << 20;

// Reads a log of any size in pieces, and keeps only the rows of the conversation.
export function* readRows(file) {
  const fd = openSync(file, 'r');
  const kept = (b) => b[0] === 123 && (b.includes('"type":"assistant"') || b.includes('"type":"user"'));
  try {
    let rest = Buffer.alloc(0);
    let skipping = false;
    const chunk = Buffer.allocUnsafe(8 << 20);
    for (let n; (n = readSync(fd, chunk, 0, chunk.length, null)); ) {
      const data = rest.length ? Buffer.concat([rest, chunk.subarray(0, n)]) : chunk.subarray(0, n);
      let from = 0;
      if (skipping) {
        from = data.indexOf(10) + 1;
        if (!from) continue;
        skipping = false;
      }
      for (let to; (to = data.indexOf(10, from)) >= 0; from = to + 1) {
        const row = data.subarray(from, to);
        if (kept(row)) yield row.toString('utf8');
        else if (row.includes('"type":"attachment"')) yield ATTACHMENT;
      }
      rest = Buffer.from(data.subarray(from));
      if (rest.length > LONGEST_ROW) { rest = Buffer.alloc(0); skipping = true; }
    }
    if (kept(rest)) yield rest.toString('utf8');
  } finally {
    closeSync(fd);
  }
}

// Turns Claude Code JSONL into an ordered list of plain events. Unknown or broken lines are skipped.
export function parseLog(jsonl) {
  return parseLines(jsonl.split('\n'));
}

export function parseLines(rows) {
  const events = [];
  const calls = new Map();
  const cwds = new Set();
  const times = [];
  let sidechain;
  for (const line of rows) {
    if (!line.startsWith('{')) continue;
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    if (!row || typeof row !== 'object') continue;
    if (typeof row.cwd === 'string') cwds.add(row.cwd);
    if (row.type === 'attachment') events.push({ type: 'note' });
    if (row.type !== 'user' && row.type !== 'assistant') continue;
    // Older logs mix a sub-agent's rows into its parent's file. They belong to another conversation.
    sidechain ??= row.isSidechain === true;
    if ((row.isSidechain === true) !== sidechain) continue;
    const time = Date.parse(row.timestamp);
    if (time) times.push(time);
    const content = row.message?.content;
    if (row.type === 'user') {
      const results = Array.isArray(content) ? content.filter((b) => b?.type === 'tool_result') : [];
      for (const r of results) {
        const call = calls.get(r.tool_use_id);
        if (!call) continue;
        if (call.type === 'bash') call.output = textOf(r.content);
        call.isError = r.is_error === true;
        call.done = true;
      }
      if (results.length) continue;
      const text = textOf(content);
      if (SHELL_PASTE.test(text)) events.push({ type: 'pasted' });
      else if (text.trim() && !row.isMeta && !NOT_HUMAN.test(text)) events.push({ type: 'human' });
      else if (text.trim()) events.push({ type: 'note' });
    } else if (row.type === 'assistant' && Array.isArray(content)) {
      for (const b of content) {
        if (b?.type === 'text' && typeof b.text === 'string' && b.text) {
          events.push({ type: 'say', text: b.text, message: row.message.id ?? row.uuid ?? String(events.length), uuid: row.uuid, at: row.timestamp });
        } else if (b?.type === 'tool_use') {
          const call = { ...toolEvent(b), cwd: typeof row.cwd === 'string' ? row.cwd : '', output: '', isError: false, done: false };
          calls.set(b.id, call);
          events.push(call);
        }
      }
    }
  }
  return { events, cwds: [...cwds], times };
}

function toolEvent({ name, input }) {
  if (name === 'Bash') return { type: 'bash', command: String(input?.command ?? ''), background: input?.run_in_background === true || BACKGROUND.test(String(input?.command ?? '')) };
  if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(name)) return { type: 'edit', path: String(input?.file_path ?? input?.notebook_path ?? '') };
  if (/^(Agent|Task|Workflow)$/.test(name)) return { type: 'agent' };
  return { type: 'tool', name };
}
