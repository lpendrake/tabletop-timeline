import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../data', () => ({
  notesData: { readNote: vi.fn() },
}));

import { notesData } from '../data';
import { loadNote } from '../load-note';

const readNote = vi.mocked(notesData.readNote);

beforeEach(() => {
  readNote.mockReset();
});

describe('loadNote', () => {
  it('splits the front matter from the body', async () => {
    readNote.mockResolvedValue('---\nid: bob\n---\n# Bob\n');

    await expect(loadNote('/campaign/notes/npcs/bob.md')).resolves.toEqual({
      frontmatter: 'id: bob',
      body: '# Bob\n',
    });
    expect(readNote).toHaveBeenCalledWith('/campaign/notes/npcs/bob.md');
  });

  it('rejects when the file no longer exists, so the editor shows a load error', async () => {
    readNote.mockResolvedValue(null);

    await expect(loadNote('/campaign/notes/npcs/gone.md')).rejects.toThrow('file not found');
  });
});
