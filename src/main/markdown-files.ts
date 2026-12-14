import * as fs from 'node:fs';
import * as path from 'node:path';

/** Every `.md` file under `dir` (case-insensitive extension), recursively; `[]` when `dir` does not exist. */
export function markdownFilesUnder(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const found: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...markdownFilesUnder(full));
    else if (entry.isFile() && path.extname(entry.name).toLowerCase() === '.md') found.push(full);
  }
  return found;
}
