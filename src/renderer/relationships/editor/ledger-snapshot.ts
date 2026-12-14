import type { Ledger } from '../../../shared/relationships';
import { relationshipsData } from '../data';

export interface LedgerSnapshot {
  /** The saved ledgers as last loaded, or `null` before the first load has answered. */
  current(): readonly Ledger[] | null;
  /** Loads the saved ledgers now and again on every relationship change. Returns the function that stops it. */
  listen(): () => void;
}

/** Waits before each retry of a failed load while nothing has loaded yet; one entry per retry. */
export const FIRST_LOAD_RETRY_DELAYS_MS = [250, 1000, 4000];

/**
 * One in-memory copy of the saved ledgers per editor, so a directive blank's
 * list reads them synchronously and never waits on IPC. Saved ledgers only
 * change when main emits a relationships-changed event, which reloads the
 * copy while the snapshot is listening (see `listen`). Until a reload
 * answers, the previous copy stays; an answer older than the latest request
 * is ignored. A failed load keeps the previous copy; while there is none yet,
 * it is retried a few times with growing waits (`FIRST_LOAD_RETRY_DELAYS_MS`),
 * and after that the next change event tries again.
 */
export function createLedgerSnapshot(): LedgerSnapshot {
  let ledgers: readonly Ledger[] | null = null;
  let latest = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const cancelRetry = (): void => {
    if (retryTimer !== null) clearTimeout(retryTimer);
    retryTimer = null;
  };

  const load = (retries = 0): void => {
    cancelRetry();
    const request = ++latest;
    relationshipsData.getAllLedgers().then(
      (next) => {
        if (request === latest) ledgers = next;
      },
      () => {
        const delay = FIRST_LOAD_RETRY_DELAYS_MS[retries];
        if (request !== latest || ledgers !== null || delay === undefined) return;
        retryTimer = setTimeout(() => load(retries + 1), delay);
      },
    );
  };

  return {
    current: () => ledgers,
    listen() {
      load();
      const unsubscribe = relationshipsData.onChanged(() => load());
      return () => {
        unsubscribe();
        cancelRetry();
        // Drops any answer still in flight.
        latest++;
      };
    },
  };
}
