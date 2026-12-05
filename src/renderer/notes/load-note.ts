import { notesData } from './data';
import { splitFrontmatter } from '../../shared/frontmatter';

/**
 * Reads a note and splits its front matter from its body. Rejects when the
 * file no longer exists, so callers show a load error rather than waiting on
 * content that will never arrive.
 */
export async function loadNote(path: string): Promise<{ frontmatter: string; body: string }> {
  const raw = await notesData.readNote(path);
  if (raw === null) throw new Error('file not found');
  return splitFrontmatter(raw);
}
