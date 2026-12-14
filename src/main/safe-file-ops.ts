import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';

/**
 * True when `to` is `from` spelled with different letter case on a
 * case-insensitive file system (macOS, Windows): the two paths are equal
 * ignoring case and resolve to the same file. File ids alone are not trusted —
 * some network and cloud drives report 0 or truncated ids for distinct files.
 */
function isCaseVariantOfSameFile(from: string, to: string): boolean {
  if (path.resolve(from).toLowerCase() !== path.resolve(to).toLowerCase()) return false;
  const a = fs.statSync(from, { bigint: true });
  const b = fs.statSync(to, { bigint: true });
  return a.ino !== 0n && a.dev === b.dev && a.ino === b.ino;
}

/**
 * Renames `from` to `to` unless `to` is a different, existing file; returns
 * whether it renamed. A case-only rename of the same file is allowed, so it
 * works on case-insensitive file systems, and a different file whose name
 * differs only in case is never overwritten. Another program (a sync client)
 * could still create `to` between the check and the rename; Node offers no
 * portable no-replace rename to close that window.
 */
export function renameWithoutOverwrite(from: string, to: string): boolean {
  if (fs.existsSync(to) && !isCaseVariantOfSameFile(from, to)) return false;
  fs.renameSync(from, to);
  return true;
}

/**
 * Replaces `linkOrFile`'s content in one step: writes a dot-prefixed temporary
 * file beside it (the file watcher ignores dot files), with the original's
 * permissions, and renames it over the original, so a crash leaves either the
 * old content or the new, never half. A symbolic link is followed, not replaced.
 */
export function writeFileAtomic(linkOrFile: string, content: string): void {
  // Write through a symbolic link to the file it points at, so the link stays a link.
  const filePath = fs.realpathSync(linkOrFile);
  const tmp = path.join(path.dirname(filePath), `.${path.basename(filePath)}.${randomUUID()}.tmp`);
  const { mode } = fs.statSync(filePath);
  try {
    fs.writeFileSync(tmp, content, { encoding: 'utf-8', flag: 'wx', mode });
    fs.chmodSync(tmp, mode);
    fs.renameSync(tmp, filePath);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
}
