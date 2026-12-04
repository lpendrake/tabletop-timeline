import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRestartController, isWatchedFile } from '../dev-electron.mjs';

const DELAY_MS = 200;

function createHarness({ exitOnKill = true } = {}) {
  const events = [];
  const children = [];
  const spawnApp = () => {
    const child = new EventEmitter();
    child.exited = false;
    child.on('exit', () => {
      child.exited = true;
    });
    child.kill = () => {
      events.push('kill');
      if (exitOnKill) queueMicrotask(() => child.emit('exit', null, 'SIGTERM'));
    };
    children.push(child);
    events.push('spawn');
    return child;
  };
  const controller = createRestartController({ spawnApp, delayMs: DELAY_MS });
  return { controller, events, children };
}

describe('dev-electron', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('only .js and .cjs files under the watched dirs trigger a restart', async () => {
    expect(isWatchedFile('dist/main/index.js')).toBe(true);
    expect(isWatchedFile('dist/preload/index.cjs')).toBe(true);
    expect(isWatchedFile('dist\\main\\index.js')).toBe(true);
    expect(isWatchedFile('dist\\preload\\index.cjs')).toBe(true);
    expect(isWatchedFile('dist\\main\\index.js.map')).toBe(false);
    expect(isWatchedFile('dist/main/index.js.map')).toBe(false);
    expect(isWatchedFile('dist/main/types.d.ts')).toBe(false);

    const { controller, events } = createHarness();
    controller.start();
    controller.onFileChange('dist/main/index.js.map');
    await vi.advanceTimersByTimeAsync(DELAY_MS * 2);
    expect(events).toEqual(['spawn']);

    controller.onFileChange('dist/main/index.js');
    await vi.advanceTimersByTimeAsync(DELAY_MS);
    expect(events).toEqual(['spawn', 'kill', 'spawn']);
  });

  it('a burst of changes causes a single restart', async () => {
    const { controller, events } = createHarness();
    controller.start();

    for (const file of ['a.js', 'b.js', 'c.cjs']) {
      controller.onFileChange(`dist/main/${file}`);
      await vi.advanceTimersByTimeAsync(DELAY_MS / 2);
    }
    await vi.advanceTimersByTimeAsync(DELAY_MS);

    expect(events).toEqual(['spawn', 'kill', 'spawn']);
  });

  it('a restart kills the running app before starting a new one', async () => {
    const { controller, events, children } = createHarness({ exitOnKill: false });
    controller.start();

    controller.onFileChange('dist/main/index.js');
    await vi.advanceTimersByTimeAsync(DELAY_MS);
    expect(events).toEqual(['spawn', 'kill']);

    children[0].emit('exit', null, 'SIGTERM');
    await vi.advanceTimersByTimeAsync(0);
    expect(events).toEqual(['spawn', 'kill', 'spawn']);
  });

  it('changes after the app exited start it again', async () => {
    const { controller, events, children } = createHarness();
    controller.start();

    children[0].emit('exit', 0, null);
    controller.onFileChange('dist/preload/index.cjs');
    await vi.advanceTimersByTimeAsync(DELAY_MS);

    expect(events).toEqual(['spawn', 'spawn']);
  });

  it('a change while the old app is still exiting never starts two apps', async () => {
    const { controller, events, children } = createHarness({ exitOnKill: false });
    controller.start();

    controller.onFileChange('dist/main/index.js');
    await vi.advanceTimersByTimeAsync(DELAY_MS);
    controller.onFileChange('dist/main/index.js');
    await vi.advanceTimersByTimeAsync(DELAY_MS);
    expect(events).toEqual(['spawn', 'kill']);

    children[0].emit('exit', null, 'SIGTERM');
    await vi.advanceTimersByTimeAsync(0);
    expect(events).toEqual(['spawn', 'kill', 'spawn']);
    expect(children.filter((child) => !child.exited)).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(DELAY_MS * 2);
    expect(events.filter((event) => event === 'spawn')).toHaveLength(2);
    expect(events.filter((event) => event === 'kill').length).toBeLessThanOrEqual(2);
  });

  it('stop during a pending restart does not start a new app', async () => {
    const waiting = createHarness();
    waiting.controller.start();
    waiting.controller.onFileChange('dist/main/index.js');
    await waiting.controller.stop();
    await vi.advanceTimersByTimeAsync(DELAY_MS * 2);
    expect(waiting.events).toEqual(['spawn', 'kill']);

    const exiting = createHarness({ exitOnKill: false });
    exiting.controller.start();
    exiting.controller.onFileChange('dist/main/index.js');
    await vi.advanceTimersByTimeAsync(DELAY_MS);
    exiting.controller.onFileChange('dist/main/index.js');
    const stopped = exiting.controller.stop();
    exiting.children[0].emit('exit', null, 'SIGTERM');
    await stopped;
    await vi.advanceTimersByTimeAsync(DELAY_MS * 2);
    expect(exiting.events).toEqual(['spawn', 'kill']);
  });
});
