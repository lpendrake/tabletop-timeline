import {
  _electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page,
  type TestInfo,
} from '@playwright/test';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
} from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BASELINE_DIR,
  campaignNameOf,
  decideScreenshot,
  needsBuild,
  planFixture,
  SCRATCH_PROJECT,
} from './launch-plan.js';
import { spawnCommandSync } from './spawn-command.js';

export interface Measurement {
  box: { x: number; y: number; width: number; height: number };
  text: string;
  scroll: {
    scrollWidth: number;
    clientWidth: number;
    scrollHeight: number;
    clientHeight: number;
    scrollTop: number;
    scrollLeft: number;
  };
  style: {
    fontFamily: string;
    fontSize: string;
    position: string;
    zIndex: string;
    opacity: string;
    overflowX: string;
    overflowY: string;
  };
}

export interface LaunchOptions {
  /** Folder name under e2e/fixtures/. */
  fixture: string;
  /**
   * The campaign folder `openCampaign()` opens by default. Required for a workspace fixture (one
   * holding `workspace.json`, copied as the whole workspace); a single-campaign fixture is its own campaign.
   */
  campaign?: string;
  /** Where `shot` writes screenshots; relative paths resolve against the repo root. */
  outputDir: string;
  /** Content size of the window; defaults to 1000×600. */
  size?: { width: number; height: number };
}

export type AppView = 'timeline' | 'notes' | 'relationships';

export interface AppHandle {
  /** The running app; replaced by `relaunch()`. */
  readonly app: ElectronApplication;
  /** The most recently opened window, so it follows a window reopened after the first closed. */
  readonly page: Page;
  /** Absolute folder `shot` writes into. */
  outputDir: string;
  /** The content size applied to the window (`page.viewportSize()` is null under Electron). */
  size: { width: number; height: number };
  /**
   * Absolute folder holding the campaign folders. A single-campaign fixture is copied to
   * `<workspaceDir>/<fixture>`; a workspace fixture is copied as `workspaceDir` itself.
   */
  workspaceDir: string;
  /** Absolute Electron user-data folder, holding `config.json`; kept across `relaunch()`. */
  userDataDir: string;
  /** Closes the app and starts it again on the same user-data and workspace folders. */
  relaunch(): Promise<void>;
  /** Opens the campaign named `name`, or the launched `campaign` (the fixture itself when none) when omitted. */
  openCampaign(name?: string): Promise<void>;
  goToView(view: AppView): Promise<void>;
  shot(name: string): Promise<string>;
  /** Writes and attaches `failed-<test title>.png`; never compared or recorded as a baseline. */
  failureShot(testInfo: TestInfo): Promise<string>;
  /**
   * Waits for at least one match to be attached, then reports every match. To assert that
   * nothing matches, use `expect(locator).toHaveCount(0)` instead.
   */
  measure(target: Locator): Promise<Measurement[]>;
  close(): Promise<void>;
}

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURES_DIR = path.join(REPO_ROOT, 'e2e', 'fixtures');
// Must fit GitHub's macOS runner: its 1024×768 screen leaves about 642 px of content height.
const DEFAULT_SIZE = { width: 1000, height: 600 };

const BUILT_OUTPUTS = ['dist/index.html', 'dist/main/index.js', 'dist/preload/index.cjs'];
const SOURCE_ROOTS = ['src', 'index.html', 'vite.config.ts', 'tsconfig.main.json', 'package.json'];

// The unmodified key that switches to each view.
const VIEW_KEYS: Record<AppView, string> = { timeline: 'F1', notes: 'F2', relationships: 'F3' };

// A test id that exists once each view has rendered.
const VIEW_TEST_IDS: Record<AppView, string> = {
  timeline: 'timeline-viewport',
  notes: 'notes-view',
  relationships: 'relationships-view',
};

const SIZE_TIMEOUT_MS = 5_000;

function newestMtimeMs(target: string): number {
  const stats = statSync(target);
  if (!stats.isDirectory()) return stats.mtimeMs;
  return readdirSync(target).reduce(
    (newest, entry) => Math.max(newest, newestMtimeMs(path.join(target, entry))),
    stats.mtimeMs,
  );
}

/** Runs `npm run build` unless dist is newer than every source. */
export function buildIfStale(): void {
  const newestSourceMtimeMs = Math.max(
    ...SOURCE_ROOTS.map((p) => newestMtimeMs(path.join(REPO_ROOT, p))),
  );
  const builtMtimesMs = BUILT_OUTPUTS.map((p) => {
    const full = path.join(REPO_ROOT, p);
    return existsSync(full) ? statSync(full).mtimeMs : null;
  });
  if (!needsBuild({ newestSourceMtimeMs, builtMtimesMs })) return;

  console.log('e2e: dist is missing or stale, running npm run build');
  const result = spawnCommandSync('npm', ['run', 'build'], { cwd: REPO_ROOT, stdio: 'inherit' });
  if (result.status !== 0) throw new Error('npm run build failed');
}

function availableFixtures(): string[] {
  return readdirSync(FIXTURES_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== '__tests__')
    .map((entry) => entry.name);
}

export async function launchApp(options: LaunchOptions): Promise<AppHandle> {
  const fixtures = availableFixtures();
  if (!fixtures.includes(options.fixture)) {
    throw new Error(
      `Unknown fixture "${options.fixture}". Available fixtures: ${fixtures.join(', ')}`,
    );
  }
  buildIfStale();

  const tempDir = mkdtempSync(path.join(tmpdir(), 'tt-e2e-'));
  const size = options.size ?? DEFAULT_SIZE;
  const outputDir = path.resolve(REPO_ROOT, options.outputDir);

  let app: ElectronApplication | undefined;
  try {
    const workspaceDir = path.join(tempDir, 'workspace');
    const userDataDir = path.join(tempDir, 'user-data');
    const fixtureDir = path.join(FIXTURES_DIR, options.fixture);
    const plan = planFixture({
      fixture: options.fixture,
      campaign: options.campaign,
      entries: readdirSync(fixtureDir),
      campaignExists: (campaign) => existsSync(path.join(fixtureDir, campaign, 'campaign.md')),
    });
    cpSync(fixtureDir, path.join(workspaceDir, plan.copyInto), { recursive: true });
    const launchedCampaignMd = path.join(workspaceDir, plan.campaignFolder, 'campaign.md');
    if (!existsSync(launchedCampaignMd)) {
      throw new Error(`"${plan.campaignFolder}" in fixture "${options.fixture}" is not a campaign`);
    }
    const launchedCampaignName = campaignNameOf(readFileSync(launchedCampaignMd, 'utf8'));
    if (!launchedCampaignName) {
      throw new Error(`${launchedCampaignMd} has no name in its frontmatter`);
    }
    mkdirSync(userDataDir, { recursive: true });
    await writeFile(
      path.join(userDataDir, 'config.json'),
      JSON.stringify({ rootDir: workspaceDir }),
    );

    // Hosts such as VS Code leak ELECTRON_RUN_AS_NODE, which makes Electron start as plain Node.
    const { ELECTRON_RUN_AS_NODE: _leaked, ...inheritedEnv } = process.env;
    let page!: Page;
    const start = async (): Promise<ElectronApplication> => {
      // Playwright supplies --no-sandbox on Linux.
      const launched = await _electron.launch({
        args: [REPO_ROOT, `--user-data-dir=${userDataDir}`],
        cwd: REPO_ROOT,
        env: { ...inheritedEnv, TT_RENDERER: 'dist' } as Record<string, string>,
      });
      app = launched;
      page = await launched.firstWindow();
      launched.on('window', (opened) => {
        page = opened;
      });
      await applyContentSize(launched, page, size);
      return launched;
    };
    await start();

    return {
      get app() {
        return app!;
      },
      get page() {
        return page;
      },
      outputDir,
      size,
      workspaceDir,
      userDataDir,
      async relaunch() {
        await app?.close();
        await start();
      },
      openCampaign: (name = launchedCampaignName) => openCampaignIn(page, name),
      async goToView(view) {
        await page.keyboard.press(VIEW_KEYS[view]);
        await page.getByTestId(VIEW_TEST_IDS[view]).first().waitFor();
      },
      async shot(name) {
        const file = path.join(outputDir, `${name}.png`);
        mkdirSync(path.dirname(file), { recursive: true });
        await page.screenshot({ path: file });
        await checkAgainstBaseline(page, name, file);
        return file;
      },
      async failureShot(testInfo) {
        const slug = testInfo.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
        const file = path.join(outputDir, `failed-${slug}.png`);
        mkdirSync(path.dirname(file), { recursive: true });
        await page.screenshot({ path: file });
        await testInfo.attach(`failed-${slug}`, { path: file, contentType: 'image/png' });
        return file;
      },
      async measure(target) {
        await target.first().waitFor({ state: 'attached' });
        return target.evaluateAll((elements) =>
          elements.map((el) => {
            const rect = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            return {
              box: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
              text: el.textContent ?? '',
              scroll: {
                scrollWidth: el.scrollWidth,
                clientWidth: el.clientWidth,
                scrollHeight: el.scrollHeight,
                clientHeight: el.clientHeight,
                scrollTop: el.scrollTop,
                scrollLeft: el.scrollLeft,
              },
              style: {
                fontFamily: style.fontFamily,
                fontSize: style.fontSize,
                position: style.position,
                zIndex: style.zIndex,
                opacity: style.opacity,
                overflowX: style.overflowX,
                overflowY: style.overflowY,
              },
            };
          }),
        );
      },
      async close() {
        try {
          await app?.close();
        } finally {
          await removeTempDir(tempDir);
        }
      },
    };
  } catch (error) {
    await app?.close().catch(() => undefined);
    await removeTempDir(tempDir);
    throw error;
  }
}

async function openCampaignIn(page: Page, name: string): Promise<void> {
  await page.getByRole('heading', { level: 2, name, exact: true }).click();
  const notice = page.getByTestId('load-notice');
  const dismiss = notice.getByRole('button', { name: 'Dismiss' });
  await dismiss.waitFor();
  const text = ((await notice.textContent()) ?? '').replace(/×$/, '').trim();
  if (!text.startsWith('Campaign loaded')) {
    throw new Error(`Opening "${name}" failed: ${text}`);
  }
  // The notice dismisses itself after 5 s, so the button may already be gone.
  await dismiss.click({ timeout: 1_000 }).catch(() => undefined);
  await notice.waitFor({ state: 'detached' });
}

/** Inside a Playwright test: attaches the screenshot to the report and compares it to its baseline. */
async function checkAgainstBaseline(page: Page, name: string, file: string): Promise<void> {
  const testInfo = test.info();
  await testInfo.attach(name, { path: file, contentType: 'image/png' });
  if (testInfo.project.name === SCRATCH_PROJECT) return;
  const snapshotName = `${name}.png`;
  const decision = decideScreenshot({
    baselineExists: existsSync(testInfo.snapshotPath(snapshotName, { kind: 'screenshot' })),
    baselinesRecorded: existsSync(path.join(REPO_ROOT, BASELINE_DIR)),
    updateSnapshots: testInfo.config.updateSnapshots,
  });
  if (decision === 'compare') {
    await expect.soft(page).toHaveScreenshot(snapshotName);
  } else if (decision === 'new') {
    const spec = path.basename(testInfo.file);
    console.log(`e2e: new screenshot ${spec}/${name} has no baseline — not compared`);
    testInfo.annotations.push({ type: 'new-screenshot', description: name });
  }
}

async function removeTempDir(dir: string): Promise<void> {
  await rm(dir, { recursive: true, force: true, maxRetries: 10 }).catch(() => undefined);
}

async function applyContentSize(
  app: ElectronApplication,
  page: Page,
  size: { width: number; height: number },
): Promise<void> {
  const workArea = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea);
  const win = await app.browserWindow(page);
  await win.evaluate(
    (w, target) => {
      w.unmaximize();
      w.setPosition(target.x, target.y);
      w.setContentSize(target.width, target.height);
    },
    { x: workArea.x, y: workArea.y, ...size },
  );
  try {
    await page.waitForFunction(
      (s) => window.innerWidth === s.width && window.innerHeight === s.height,
      size,
      { timeout: SIZE_TIMEOUT_MS },
    );
  } catch {
    const actual = await page.evaluate(() => ({
      width: window.innerWidth,
      height: window.innerHeight,
    }));
    throw new Error(
      `Window content size ${actual.width}×${actual.height} never reached the requested ` +
        `${size.width}×${size.height}; the primary display work area is ` +
        `${workArea.width}×${workArea.height}`,
    );
  }
}
