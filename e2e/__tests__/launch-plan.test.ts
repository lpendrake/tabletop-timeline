import { describe, it, expect } from 'vitest';
import {
  displayCommand,
  needsBuild,
  quoteForWindowsShell,
  decideScreenshot,
  planFixture,
  campaignNameOf,
} from '../launch-plan.js';

describe('decideScreenshot', () => {
  it('compares a screenshot only when a baseline exists or baselines are being recorded', () => {
    expect(
      decideScreenshot({
        baselineExists: true,
        baselinesRecorded: true,
        updateSnapshots: 'missing',
      }),
    ).toBe('compare');
    expect(
      decideScreenshot({ baselineExists: false, baselinesRecorded: false, updateSnapshots: 'all' }),
    ).toBe('compare');
  });

  it('reports a screenshot with no baseline as new when other baselines exist', () => {
    expect(
      decideScreenshot({
        baselineExists: false,
        baselinesRecorded: true,
        updateSnapshots: 'missing',
      }),
    ).toBe('new');
  });

  it('stays silent when no baselines have been recorded', () => {
    expect(
      decideScreenshot({
        baselineExists: false,
        baselinesRecorded: false,
        updateSnapshots: 'missing',
      }),
    ).toBe('skip');
    expect(
      decideScreenshot({
        baselineExists: false,
        baselinesRecorded: false,
        updateSnapshots: 'none',
      }),
    ).toBe('skip');
  });
});

describe('displayCommand', () => {
  const command = ['playwright', 'test'];

  it('on Linux without DISPLAY, wraps the command in xvfb-run with a 1920×1080 screen', () => {
    expect(displayCommand({ platform: 'linux', env: {}, command })).toEqual([
      'xvfb-run',
      '-a',
      '--server-args=-screen 0 1920x1080x24',
      'playwright',
      'test',
    ]);
  });

  it("leaves the command alone when DISPLAY is set or the platform isn't Linux", () => {
    expect(displayCommand({ platform: 'linux', env: { DISPLAY: ':0' }, command })).toBeNull();
    expect(displayCommand({ platform: 'win32', env: {}, command })).toBeNull();
    expect(displayCommand({ platform: 'darwin', env: {}, command })).toBeNull();
  });
});

describe('quoteForWindowsShell', () => {
  it('leaves the command name and plain arguments unquoted so Windows batch shims find their own folder', () => {
    expect(quoteForWindowsShell('npm', ['run', 'build'])).toBe('npm run build');
    expect(quoteForWindowsShell('npm', ['install', '-g', '@scope/pkg'])).toBe(
      'npm install -g @scope/pkg',
    );
  });

  it('quotes arguments with spaces and quotes for the Windows shell', () => {
    expect(quoteForWindowsShell('playwright', ['test', '-g', 'sticky header', 'say "hi"'])).toBe(
      'playwright test -g "sticky header" "say \\"hi\\""',
    );
  });

  it('quotes arguments containing cmd.exe metacharacters', () => {
    expect(quoteForWindowsShell('tool', ['a&b', '50%', 'x|y', ''])).toBe(
      'tool "a&b" "50%" "x|y" ""',
    );
  });
});

describe('needsBuild', () => {
  it('rebuilds when dist is missing or any source is newer than the build', () => {
    expect(needsBuild({ newestSourceMtimeMs: 100, builtMtimesMs: [200, null, 200] })).toBe(true);
    expect(needsBuild({ newestSourceMtimeMs: 100, builtMtimesMs: [200, 50, 200] })).toBe(true);
  });

  it('skips the build when dist is newer than every source', () => {
    expect(needsBuild({ newestSourceMtimeMs: 100, builtMtimesMs: [100, 200, 300] })).toBe(false);
  });
});

describe('planFixture', () => {
  const exists = (known: string[]) => (campaign: string) => known.includes(campaign);

  it('copies a single-campaign fixture into a folder of its own name and opens it', () => {
    expect(
      planFixture({
        fixture: 'reputation',
        campaign: undefined,
        entries: ['campaign.md', 'notes'],
        campaignExists: exists([]),
      }),
    ).toEqual({ copyInto: 'reputation', campaignFolder: 'reputation' });
  });

  it('copies a workspace fixture as the workspace root and opens the requested campaign', () => {
    expect(
      planFixture({
        fixture: 'track-library',
        campaign: 'alpha',
        entries: ['workspace.json', 'alpha', 'beta'],
        campaignExists: exists(['alpha', 'beta']),
      }),
    ).toEqual({ copyInto: '', campaignFolder: 'alpha' });
  });

  it('refuses a workspace fixture without a campaign', () => {
    expect(() =>
      planFixture({
        fixture: 'track-library',
        campaign: undefined,
        entries: ['workspace.json', 'alpha'],
        campaignExists: exists(['alpha']),
      }),
    ).toThrow(/workspace fixture.*campaign/);
  });

  it('refuses a workspace fixture campaign that is not a campaign folder', () => {
    expect(() =>
      planFixture({
        fixture: 'track-library',
        campaign: 'gamma',
        entries: ['workspace.json', 'alpha'],
        campaignExists: exists(['alpha']),
      }),
    ).toThrow(/no campaign folder "gamma"/);
  });

  it('refuses a campaign option on a single-campaign fixture', () => {
    expect(() =>
      planFixture({
        fixture: 'reputation',
        campaign: 'alpha',
        entries: ['campaign.md'],
        campaignExists: exists([]),
      }),
    ).toThrow(/single campaign/);
  });
});

describe('campaignNameOf', () => {
  it('reads the name from the frontmatter', () => {
    expect(campaignNameOf('---\nid: ab12\nname: Alpha Campaign\n---\n\n# Alpha')).toBe(
      'Alpha Campaign',
    );
  });

  it('is null without frontmatter or a name', () => {
    expect(campaignNameOf('# Alpha')).toBeNull();
    expect(campaignNameOf('---\nid: ab12\n---\n')).toBeNull();
  });
});
