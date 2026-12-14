import * as fs from 'node:fs';
import * as path from 'node:path';

/** True when both paths name the same file, e.g. two spellings of one name on a case-insensitive file system. */
function isSameFile(a: string, b: string): boolean {
  const sa = fs.statSync(a, { bigint: true });
  const sb = fs.statSync(b, { bigint: true });
  return sa.dev === sb.dev && sa.ino === sb.ino;
}

/**
 * Renames `from` to `to` unless `to` is a different, existing file; returns
 * whether it renamed. A name that differs from `from` only in case counts as
 * free, so a case-only rename works on case-insensitive file systems (macOS,
 * Windows) and a file that merely differs in case is never overwritten.
 */
export function renameWithoutOverwrite(from: string, to: string): boolean {
  if (fs.existsSync(to) && !isSameFile(from, to)) return false;
  fs.renameSync(from, to);
  return true;
}

/**
 * Replaces `filePath`'s content in one step: writes a dot-prefixed temporary
 * file beside it (the file watcher ignores dot files) and renames it over the
 * original, so a crash leaves either the old content or the new, never half.
 */
export function writeFileAtomic(filePath: string, content: string): void {
  const tmp = path.join(path.dirname(filePath), `.${path.basename(filePath)}.${process.pid}.tmp`);
  try {
    fs.writeFileSync(tmp, content, { encoding: 'utf-8', flag: 'wx' });
    fs.renameSync(tmp, filePath);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
}
