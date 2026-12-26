import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const made = [];
// On exit rather than after each test, so a failed or crashed file still cleans up.
process.on('exit', () => { for (const dir of made) rmSync(dir, { recursive: true, force: true }); });

export function temp() {
  const dir = mkdtempSync(join(tmpdir(), 'dil-'));
  made.push(dir);
  return dir;
}
