import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { extname } from 'node:path';
import { pathToFileURL } from 'node:url';
import chokidar from 'chokidar';

const WATCH_DIRS = ['dist/main', 'dist/preload'];
const WATCHED_EXTENSIONS = new Set(['.js', '.cjs']);
const RESTART_DELAY_MS = 200;

export function isWatchedFile(path) {
  return WATCHED_EXTENSIONS.has(extname(path));
}

/**
 * Owns the app process and the debounce timer. A burst of file changes causes
 * one restart: the running app is killed and has exited before the next spawn.
 * Restarts are single-flight: a change that arrives while one is in progress
 * only marks it dirty, and when that restart finishes it schedules exactly one
 * more debounced restart. If the app exited on its own (or failed to start),
 * the next change starts it again.
 */
export function createRestartController({ spawnApp, delayMs }) {
  let child = null; // { app, gone } for the running app
  let killing = null; // the pending exit of the app we already asked to stop
  let timer = null;
  let restarting = false;
  let dirty = false;
  let stopped = false;

  function launch() {
    const app = spawnApp();
    const gone = new Promise((resolve) => {
      const onGone = () => {
        if (child && child.app === app) {
          child = null;
          killing = null;
        }
        resolve();
      };
      app.once('exit', onGone);
      app.once('error', onGone);
    });
    child = { app, gone };
  }

  function killChild() {
    if (!child) return Promise.resolve();
    if (!killing) {
      killing = child.gone;
      child.app.kill();
    }
    return killing;
  }

  function schedule() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(restart, delayMs);
  }

  async function restart() {
    timer = null;
    restarting = true;
    await killChild();
    if (!stopped) launch();
    restarting = false;
    if (dirty && !stopped) {
      dirty = false;
      schedule();
    }
  }

  return {
    start() {
      launch();
    },
    onFileChange(path) {
      if (stopped || !isWatchedFile(path)) return;
      if (restarting) {
        dirty = true;
        return;
      }
      schedule();
    },
    async stop() {
      stopped = true;
      dirty = false;
      if (timer) clearTimeout(timer);
      timer = null;
      await killChild();
    },
  };
}

function main() {
  const electronBinary = createRequire(import.meta.url)('electron');

  let running = false;

  const spawnApp = () => {
    console.log('[dev-electron] starting app');
    const app = spawn(electronBinary, ['.'], { stdio: 'inherit', cwd: process.cwd() });
    running = true;
    app.on('error', (error) => {
      running = false;
      console.log(`[dev-electron] failed to start Electron: ${error.message}`);
    });
    // A SIGTERM exit is our own restart or shutdown, not the user closing the app.
    app.on('exit', (_code, signal) => {
      running = false;
      if (signal !== 'SIGTERM') console.log('[dev-electron] app exited — waiting for changes');
    });
    return app;
  };

  const controller = createRestartController({ spawnApp, delayMs: RESTART_DELAY_MS });

  const watcher = chokidar.watch(WATCH_DIRS, { ignoreInitial: true });
  for (const event of ['add', 'change', 'unlink']) {
    watcher.on(event, (path) => {
      if (isWatchedFile(path)) {
        console.log(`[dev-electron] ${event} ${path} — ${running ? 'restarting' : 'starting'}`);
      }
      controller.onFileChange(path);
    });
  }

  // A second signal means Electron ignored the first one: stop waiting for it.
  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) process.exit(1);
    shuttingDown = true;
    await controller.stop();
    await watcher.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  controller.start();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
