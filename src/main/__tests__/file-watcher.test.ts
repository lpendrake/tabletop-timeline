import { describe, it, expect, vi, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { WebContents } from 'electron';

vi.mock('electron', () => ({ BrowserWindow: vi.fn() }));

import { FileWatcher, shouldNotify } from '../fileWatcher.js';

describe('shouldNotify', () => {
  const quiet = {
    touched: [],
    invalidChanged: false,
    knownNotesChanged: false,
    titleChanged: false,
  };

  it('is false when nothing changed', () => {
    expect(shouldNotify(quiet)).toBe(false);
  });

  it('shouldNotify is true for a title-only change', () => {
    expect(shouldNotify({ ...quiet, titleChanged: true })).toBe(true);
  });
});

describe('FileWatcher renderer routing', () => {
  const watcher = new FileWatcher();
  let dir = '';

  afterEach(() => {
    watcher.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  function fakeRenderer() {
    const state = { destroyed: false };
    const send = vi.fn();
    const renderer = { send, isDestroyed: () => state.destroyed } as unknown as WebContents;
    return { renderer, send, state };
  }

  async function startIn(renderer: WebContents): Promise<string> {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'file-watcher-'));
    fs.mkdirSync(path.join(dir, 'notes'));
    await watcher.start(dir, renderer);
    return path.join(dir, 'notes');
  }

  it('file changes are sent to the renderer that opened the campaign', async () => {
    const { renderer, send } = fakeRenderer();
    const notes = await startIn(renderer);
    const file = path.join(notes, 'elara.md');

    // The watcher ignores files that exist before its initial scan ends, so keep writing.
    let version = 0;
    await vi.waitFor(
      () => {
        fs.writeFileSync(file, `# Elara ${version++}\n`);
        expect(send).toHaveBeenCalledWith('fs:changed', expect.objectContaining({ path: file }));
        expect(send).toHaveBeenCalledWith(
          'entity:indexDelta',
          expect.objectContaining({ entry: expect.objectContaining({ path: 'notes/elara.md' }) }),
        );
      },
      { timeout: 5000, interval: 300 },
    );
  });

  it('nothing is sent once that renderer is destroyed', async () => {
    const { renderer, send, state } = fakeRenderer();
    const notes = await startIn(renderer);
    let version = 0;
    await vi.waitFor(
      () => {
        fs.writeFileSync(path.join(notes, 'a.md'), `# A ${version++}\n`);
        expect(send).toHaveBeenCalled();
      },
      { timeout: 5000, interval: 300 },
    );

    state.destroyed = true;
    send.mockClear();
    fs.writeFileSync(path.join(notes, 'b.md'), '# B\n');
    fs.writeFileSync(path.join(notes, 'a.md'), '# A changed\n');
    await new Promise((resolve) => setTimeout(resolve, 800));

    expect(send).not.toHaveBeenCalled();
  });
});
