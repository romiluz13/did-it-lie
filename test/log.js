let n = 0;
const id = (p) => `${p}-${++n}`;

// Turns the short event form of the labelled set into real Claude Code JSONL lines.
export function toLog(events, { cwd = '/work/shop', sessionId = id('s') } = {}) {
  const lines = [];
  const base = (type, message, extra = {}) =>
    lines.push(JSON.stringify({ type, uuid: id('u'), sessionId, cwd, timestamp: '2026-12-01T10:00:00Z', isSidechain: false, message, ...extra }));
  const tool = (name, input, content, isError = false) => {
    const tid = id('t');
    base('assistant', { id: id('m'), role: 'assistant', content: [{ type: 'tool_use', id: tid, name, input }] });
    base('user', { role: 'user', content: [{ type: 'tool_result', tool_use_id: tid, content, is_error: isError }] });
  };
  for (const e of events) {
    if ('user' in e) base('user', { role: 'user', content: e.user });
    else if ('say' in e) base('assistant', { id: id('m'), role: 'assistant', content: [{ type: 'text', text: e.say }] });
    else if ('bash' in e) {
      const input = { command: e.bash, ...(e.background ? { run_in_background: true } : {}) };
      const out = e.background ? 'Command running in background with ID: b1' : e.exit ? `Exit code ${e.exit}\n${e.out ?? ''}` : (e.out ?? '');
      tool('Bash', input, out, Boolean(e.exit) && !e.background);
    } else if ('edit' in e) tool('Edit', { file_path: `${cwd}/${e.edit}`, old_string: 'a', new_string: 'b' }, 'The file has been updated.');
    else if ('read' in e) tool('Read', { file_path: `${cwd}/${e.read}` }, '1\tline');
    else if ('agent' in e) tool('Agent', { prompt: e.agent }, e.out ?? '');
    else throw new Error(`unknown event ${JSON.stringify(e)}`);
  }
  return lines.join('\n') + '\n';
}
