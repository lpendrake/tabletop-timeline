export interface DisplayCommandInput {
  platform: NodeJS.Platform;
  env: NodeJS.ProcessEnv;
  command: string[];
}

/** Wraps the command in a virtual display on Linux without one; null when none is needed. */
export function displayCommand({ platform, env, command }: DisplayCommandInput): string[] | null {
  if (platform !== 'linux' || env.DISPLAY) return null;
  return ['xvfb-run', '-a', '--server-args=-screen 0 1920x1080x24', ...command];
}

const NEEDS_WINDOWS_QUOTING = /[\s"&|<>^%()!;,=]|^$/;

/**
 * One command line for a Windows shell. A part is double-quoted, with embedded quotes escaped,
 * only when it is empty or contains whitespace, a quote or a cmd.exe metacharacter, so such
 * arguments survive the shell. Everything else, the command name included, stays bare: cmd.exe
 * resolves `%~dp0` in a batch file started by a quoted bare name (`"npm"`) to the current
 * directory instead of the batch file's folder, which breaks `npm.cmd`.
 */
export function quoteForWindowsShell(file: string, args: string[]): string {
  return [file, ...args]
    .map((part) => (NEEDS_WINDOWS_QUOTING.test(part) ? `"${part.replaceAll('"', '\\"')}"` : part))
    .join(' ');
}

export interface NeedsBuildInput {
  newestSourceMtimeMs: number;
  /** One entry per built output; null when that output does not exist. */
  builtMtimesMs: (number | null)[];
}

export function needsBuild({ newestSourceMtimeMs, builtMtimesMs }: NeedsBuildInput): boolean {
  return builtMtimesMs.some((mtime) => mtime === null || mtime < newestSourceMtimeMs);
}

/** Where baseline screenshots are recorded, relative to the repo root. */
export const BASELINE_DIR = 'e2e/output/baseline';

/** Playwright projects: committed specs, and the gitignored throwaway specs agents write to look around. */
export const SPECS_PROJECT = 'specs';
export const SCRATCH_PROJECT = 'scratch';

export interface ScreenshotDecisionInput {
  baselineExists: boolean;
  /** Whether any baselines have been recorded for this run. */
  baselinesRecorded: boolean;
  /** Playwright's `updateSnapshots` setting for the run. */
  updateSnapshots: 'all' | 'changed' | 'missing' | 'none';
}

/**
 * 'compare': a baseline exists, or the run is recording baselines.
 * 'new': the run compares against recorded baselines but this screenshot has none, so it is
 * reported rather than silently passed.
 * 'skip': no baselines at all, so ordinary runs never fail on or mention screenshots.
 */
export function decideScreenshot({
  baselineExists,
  baselinesRecorded,
  updateSnapshots,
}: ScreenshotDecisionInput): 'compare' | 'new' | 'skip' {
  if (baselineExists || updateSnapshots === 'all') return 'compare';
  return baselinesRecorded ? 'new' : 'skip';
}

/** A fixture folder holding this file is copied as the whole workspace, one campaign folder per subfolder. */
export const WORKSPACE_MARKER = 'workspace.json';

export interface FixturePlanInput {
  fixture: string;
  /** Campaign folder requested by the caller. */
  campaign: string | undefined;
  /** Names of the files and folders at the top of the fixture. */
  entries: string[];
  /** Whether `<fixture>/<campaign>/campaign.md` exists; only consulted for a workspace fixture. */
  campaignExists: (campaign: string) => boolean;
}

export interface FixturePlan {
  /** Where the fixture's contents land, relative to the workspace root; '' means they are the workspace root. */
  copyInto: string;
  /** The campaign folder, relative to the workspace root. */
  campaignFolder: string;
}

/**
 * A workspace fixture is copied as the workspace root and needs `campaign` to name one of its
 * campaign folders. A single-campaign fixture is copied into a folder of its own name, and is
 * its own campaign.
 */
export function planFixture({
  fixture,
  campaign,
  entries,
  campaignExists,
}: FixturePlanInput): FixturePlan {
  if (!entries.includes(WORKSPACE_MARKER)) {
    if (campaign !== undefined && campaign !== fixture) {
      throw new Error(
        `Fixture "${fixture}" is a single campaign: omit \`campaign\` (got "${campaign}")`,
      );
    }
    return { copyInto: fixture, campaignFolder: fixture };
  }
  if (!campaign) {
    throw new Error(
      `Fixture "${fixture}" is a workspace fixture: pass \`campaign\` to say which of its campaign folders to open`,
    );
  }
  if (!campaignExists(campaign)) {
    throw new Error(
      `Fixture "${fixture}" has no campaign folder "${campaign}" (a campaign folder contains campaign.md)`,
    );
  }
  return { copyInto: '', campaignFolder: campaign };
}

/** The `name` in a campaign.md frontmatter block, or null when there is none. */
export function campaignNameOf(campaignMd: string): string | null {
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(campaignMd);
  const line = frontmatter?.[1].split(/\r?\n/).find((l) => l.startsWith('name:'));
  const name = line?.slice('name:'.length).trim();
  return name ? name : null;
}
