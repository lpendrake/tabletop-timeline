import { describe, it, expect, afterEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const { handlers } = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
}));

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, fn: (...args: unknown[]) => unknown) => handlers.set(channel, fn),
  },
  shell: { trashItem: vi.fn() },
}));

import { registerTimelineIpcHandlers } from '../timelineIpcHandlers.js';

const tmpDirs: string[] = [];

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
  tmpDirs.length = 0;
});

describe('timeline:listEvents IPC handler', () => {
  it('listing events skips an unreadable event and returns the rest', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tti-list-events-'));
    tmpDirs.push(dir);
    const timeline = path.join(dir, 'timeline');
    fs.mkdirSync(timeline);
    fs.writeFileSync(path.join(timeline, '0001-001-good.md'), '---\nid: ev01\ntitle: Good\n---\n');
    fs.writeFileSync(path.join(timeline, '0002-002-evil.md'), '---js\n({ id: "x" })\n---\n');
    fs.writeFileSync(path.join(timeline, '0003-003-bad.md'), '---\ntitle: Foo: Bar\n---\n');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    registerTimelineIpcHandlers();
    const items = handlers.get('timeline:listEvents')!({}, dir) as { filename: string }[];

    expect(items.map((i) => i.filename)).toEqual(['0001-001-good.md']);
    expect(consoleError).toHaveBeenCalledTimes(2);
  });
});
