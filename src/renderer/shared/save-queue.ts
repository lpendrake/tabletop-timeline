/**
 * Save scheduling, non-React and usable from hooks and plain modules:
 * a debounced queue that batches rapid changes into one write of the latest
 * value, and a chain that runs writes one at a time.
 */

export interface SaveQueue<T> {
  /** Replaces the pending value and (re)arms the debounce timer. */
  schedule(value: T): void;
  /** Writes the pending value immediately, if any, and clears the timer. */
  flush(): void;
  /** Drops the pending value without writing it. */
  cancel(): void;
}

export function createSaveQueue<T>(save: (value: T) => void, delayMs: number): SaveQueue<T> {
  let pending: T | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function clearTimer() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  return {
    schedule(value: T) {
      pending = value;
      clearTimer();
      timer = setTimeout(() => {
        timer = null;
        const toSave = pending;
        pending = null;
        if (toSave !== null) save(toSave);
      }, delayMs);
    },
    flush() {
      clearTimer();
      const toSave = pending;
      pending = null;
      if (toSave !== null) save(toSave);
    },
    cancel() {
      clearTimer();
      pending = null;
    },
  };
}

export interface SaveChain {
  /** Runs `task` once every task queued before it has finished. A task that
   *  fails rejects its own promise and does not stop the ones after it. */
  run<R>(task: () => Promise<R>): Promise<R>;
}

export function createSaveChain(): SaveChain {
  let tail: Promise<unknown> = Promise.resolve();
  return {
    run(task) {
      const result = tail.then(task);
      tail = result.catch(() => {});
      return result;
    },
  };
}
