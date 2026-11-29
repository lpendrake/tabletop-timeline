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
