import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Ledger } from '../../../../shared/relationships';

const state = vi.hoisted(() => ({
  onChangedCbs: [] as Array<() => void>,
}));
const getAllLedgers = vi.hoisted(() => vi.fn<() => Promise<Ledger[]>>());

vi.mock('../../data', () => ({
  relationshipsData: {
    getAllLedgers: () => getAllLedgers(),
    onChanged: (cb: () => void) => {
      state.onChangedCbs.push(cb);
      return () => {
        state.onChangedCbs = state.onChangedCbs.filter((c) => c !== cb);
      };
    },
  },
}));

import { FIRST_LOAD_RETRY_DELAYS_MS, createLedgerSnapshot } from '../ledger-snapshot';

const FIRST: Ledger[] = [{ holder: 'h', observer: 'o', track: 'tg01', deltas: [] }];
const SECOND: Ledger[] = [];

function fireChange() {
  for (const cb of [...state.onChangedCbs]) cb();
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Lets pending promise callbacks run. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('createLedgerSnapshot', () => {
  beforeEach(() => {
    getAllLedgers.mockReset();
    getAllLedgers.mockResolvedValue(FIRST);
    state.onChangedCbs = [];
  });

  it('holds nothing and fetches nothing until it listens', () => {
    const snapshot = createLedgerSnapshot();
    expect(snapshot.current()).toBeNull();
    expect(getAllLedgers).not.toHaveBeenCalled();
    expect(state.onChangedCbs).toHaveLength(0);
  });

  it('loads on listen and then answers synchronously, without fetching again', async () => {
    const snapshot = createLedgerSnapshot();
    snapshot.listen();
    expect(snapshot.current()).toBeNull();
    await flush();
    expect(snapshot.current()).toBe(FIRST);
    expect(snapshot.current()).toBe(FIRST);
    expect(getAllLedgers).toHaveBeenCalledTimes(1);
  });

  it('a change event from main refreshes it, keeping the old copy until the new one arrives', async () => {
    const snapshot = createLedgerSnapshot();
    snapshot.listen();
    await flush();
    const next = deferred<Ledger[]>();
    getAllLedgers.mockReturnValueOnce(next.promise);
    fireChange();
    expect(snapshot.current()).toBe(FIRST);
    next.resolve(SECOND);
    await flush();
    expect(snapshot.current()).toBe(SECOND);
  });

  it('an older answer arriving after a newer one is ignored', async () => {
    const first = deferred<Ledger[]>();
    const second = deferred<Ledger[]>();
    getAllLedgers.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const snapshot = createLedgerSnapshot();
    snapshot.listen();
    fireChange();
    second.resolve(SECOND);
    await flush();
    first.resolve(FIRST);
    await flush();
    expect(snapshot.current()).toBe(SECOND);
  });

  it('a failed load keeps the previous copy', async () => {
    const snapshot = createLedgerSnapshot();
    snapshot.listen();
    await flush();
    getAllLedgers.mockRejectedValueOnce(new Error('ipc down'));
    fireChange();
    await flush();
    expect(snapshot.current()).toBe(FIRST);
  });

  describe('when the first load fails', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('retries by itself, without waiting for a change event', async () => {
      getAllLedgers.mockRejectedValueOnce(new Error('ipc down'));
      const snapshot = createLedgerSnapshot();
      snapshot.listen();
      await vi.advanceTimersByTimeAsync(0);
      expect(snapshot.current()).toBeNull();
      await vi.advanceTimersByTimeAsync(FIRST_LOAD_RETRY_DELAYS_MS[0]);
      expect(snapshot.current()).toBe(FIRST);
      expect(getAllLedgers).toHaveBeenCalledTimes(2);
    });

    it('gives up after a few retries, until the next change event', async () => {
      getAllLedgers.mockRejectedValue(new Error('ipc down'));
      const snapshot = createLedgerSnapshot();
      snapshot.listen();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(getAllLedgers).toHaveBeenCalledTimes(1 + FIRST_LOAD_RETRY_DELAYS_MS.length);
      expect(snapshot.current()).toBeNull();

      getAllLedgers.mockResolvedValue(FIRST);
      fireChange();
      await vi.advanceTimersByTimeAsync(0);
      expect(snapshot.current()).toBe(FIRST);
    });

    it('stops retrying once unsubscribed', async () => {
      getAllLedgers.mockRejectedValue(new Error('ipc down'));
      const snapshot = createLedgerSnapshot();
      const unsubscribe = snapshot.listen();
      await vi.advanceTimersByTimeAsync(0);
      unsubscribe();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(getAllLedgers).toHaveBeenCalledTimes(1);
    });
  });

  it('does not retry a failed reload while it holds a copy', async () => {
    vi.useFakeTimers();
    try {
      const snapshot = createLedgerSnapshot();
      snapshot.listen();
      await vi.advanceTimersByTimeAsync(0);
      getAllLedgers.mockRejectedValueOnce(new Error('ipc down'));
      fireChange();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(getAllLedgers).toHaveBeenCalledTimes(2);
      expect(snapshot.current()).toBe(FIRST);
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops listening, and drops an answer in flight, once the returned unsubscribe runs', async () => {
    const pending = deferred<Ledger[]>();
    getAllLedgers.mockReturnValueOnce(pending.promise);
    const snapshot = createLedgerSnapshot();
    const unsubscribe = snapshot.listen();
    expect(state.onChangedCbs).toHaveLength(1);
    unsubscribe();
    expect(state.onChangedCbs).toHaveLength(0);
    pending.resolve(FIRST);
    await flush();
    expect(snapshot.current()).toBeNull();
  });
});
