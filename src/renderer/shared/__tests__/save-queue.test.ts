import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createSaveChain, createSaveQueue } from '../save-queue';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('createSaveQueue', () => {
  it('debounces: only the last scheduled value is saved after the delay', () => {
    const save = vi.fn();
    const queue = createSaveQueue(save, 300);

    queue.schedule('a');
    vi.advanceTimersByTime(100);
    queue.schedule('b');
    vi.advanceTimersByTime(299);
    expect(save).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);

    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith('b');
  });

  it('flush writes immediately and cancels the pending timer', () => {
    const save = vi.fn();
    const queue = createSaveQueue(save, 300);

    queue.schedule('a');
    queue.flush();
    expect(save).toHaveBeenCalledWith('a');

    save.mockClear();
    vi.advanceTimersByTime(1000);
    expect(save).not.toHaveBeenCalled();
  });

  it('flush is a no-op when nothing is pending', () => {
    const save = vi.fn();
    createSaveQueue(save, 300).flush();
    expect(save).not.toHaveBeenCalled();
  });

  it('cancel drops the pending value without writing it', () => {
    const save = vi.fn();
    const queue = createSaveQueue(save, 300);

    queue.schedule('a');
    queue.cancel();
    vi.advanceTimersByTime(1000);
    queue.flush();
    expect(save).not.toHaveBeenCalled();
  });
});

describe('createSaveChain', () => {
  it('runs each task only after the one before it has finished', async () => {
    vi.useRealTimers();
    const chain = createSaveChain();
    const order: string[] = [];
    let finishFirst!: () => void;

    const first = chain.run(
      () =>
        new Promise<void>((resolve) => {
          order.push('first starts');
          finishFirst = () => {
            order.push('first ends');
            resolve();
          };
        }),
    );
    const second = chain.run(async () => {
      order.push('second starts');
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(order).toEqual(['first starts']);

    finishFirst();
    await Promise.all([first, second]);
    expect(order).toEqual(['first starts', 'first ends', 'second starts']);
  });

  it('a failed task rejects its own promise and the next task still runs', async () => {
    vi.useRealTimers();
    const chain = createSaveChain();

    const failed = chain.run(() => Promise.reject(new Error('disk full')));
    const next = chain.run(async () => 'written');

    await expect(failed).rejects.toThrow('disk full');
    await expect(next).resolves.toBe('written');
  });
});
