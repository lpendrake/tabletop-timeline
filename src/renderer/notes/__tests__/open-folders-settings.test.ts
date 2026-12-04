// @vitest-environment happy-dom

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  loadOpenFolders,
  createOpenFoldersSaver,
  OPEN_FOLDERS_SAVE_DELAY_MS,
} from '../open-folders-settings';

const fsApiStub = {
  getCampaignOpenNoteFolders: vi.fn<(p: string) => Promise<string[]>>(),
  setCampaignOpenNoteFolders: vi.fn<(p: string, keys: string[]) => Promise<void>>(),
};

vi.stubGlobal('window', { ...globalThis.window, fsApi: fsApiStub });

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  fsApiStub.setCampaignOpenNoteFolders.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('open folders settings', () => {
  it('rapid saves are combined into one write of the latest folders', () => {
    const saver = createOpenFoldersSaver('/c');
    saver.save(['a']);
    vi.advanceTimersByTime(OPEN_FOLDERS_SAVE_DELAY_MS - 1);
    saver.save(['a', 'b']);
    saver.save(['a', 'b', 'c']);
    expect(fsApiStub.setCampaignOpenNoteFolders).not.toHaveBeenCalled();
    vi.advanceTimersByTime(OPEN_FOLDERS_SAVE_DELAY_MS);
    expect(fsApiStub.setCampaignOpenNoteFolders).toHaveBeenCalledTimes(1);
    expect(fsApiStub.setCampaignOpenNoteFolders).toHaveBeenCalledWith('/c', ['a', 'b', 'c']);
  });

  it('flushing writes a pending save immediately', () => {
    const saver = createOpenFoldersSaver('/c');
    saver.flush();
    expect(fsApiStub.setCampaignOpenNoteFolders).not.toHaveBeenCalled();
    saver.save(['npcs']);
    saver.flush();
    expect(fsApiStub.setCampaignOpenNoteFolders).toHaveBeenCalledWith('/c', ['npcs']);
    vi.advanceTimersByTime(OPEN_FOLDERS_SAVE_DELAY_MS * 2);
    expect(fsApiStub.setCampaignOpenNoteFolders).toHaveBeenCalledTimes(1);
  });

  it("loading returns the campaign's saved open folders", async () => {
    fsApiStub.getCampaignOpenNoteFolders.mockResolvedValue(['npcs', 'npcs/allies']);
    expect(await loadOpenFolders('/c')).toEqual(['npcs', 'npcs/allies']);
    expect(fsApiStub.getCampaignOpenNoteFolders).toHaveBeenCalledWith('/c');
  });

  it('a failing save is ignored without an unhandled error', async () => {
    const saver = createOpenFoldersSaver('/c');
    fsApiStub.setCampaignOpenNoteFolders.mockRejectedValue(new Error('disk full'));
    saver.save(['a']);
    expect(() => saver.flush()).not.toThrow();
    await Promise.resolve();
    fsApiStub.setCampaignOpenNoteFolders.mockImplementation(() => {
      throw new Error('ipc down');
    });
    saver.save(['b']);
    expect(() => saver.flush()).not.toThrow();
    expect(fsApiStub.setCampaignOpenNoteFolders).toHaveBeenCalledTimes(2);
  });

  it('a failing settings read is reported as unavailable', async () => {
    fsApiStub.getCampaignOpenNoteFolders.mockRejectedValue(new Error('boom'));
    expect(await loadOpenFolders('/c')).toBeNull();
    fsApiStub.getCampaignOpenNoteFolders.mockResolvedValue('nope' as unknown as string[]);
    expect(await loadOpenFolders('/c')).toBeNull();
  });

  it('a campaign with no open folders loads as an empty list', async () => {
    fsApiStub.getCampaignOpenNoteFolders.mockResolvedValue([]);
    expect(await loadOpenFolders('/c')).toEqual([]);
  });
});
