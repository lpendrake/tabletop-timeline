import { describe, it, expect, afterEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { countCampaignsUsingTrack } from '../track-usage-scan.js';

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return { ...actual, readFileSync: vi.fn(actual.readFileSync) };
});

const DIRECTIVE =
  '{{rp01.change Rep change: {amount:-2} {observer:[[a1b2]]} rep for {holder:[[c3d4]]} — {reason:attacked}}}';

const tmpDirs: string[] = [];

function workspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tti-track-usage-'));
  tmpDirs.push(dir);
  return dir;
}

function writeFile(root: string, rel: string, content: string): void {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf-8');
}

function campaign(root: string, name: string): void {
  writeFile(root, `${name}/campaign.md`, `---\nid: ab12\nname: ${name}\n---\n`);
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
  tmpDirs.length = 0;
});

describe('countCampaignsUsingTrack', () => {
  it('counts each campaign once, however many directives it has', () => {
    const root = workspace();
    campaign(root, 'one');
    campaign(root, 'two');
    campaign(root, 'three');
    writeFile(root, 'one/notes/a.md', `---\nid: a1b2\n---\n${DIRECTIVE}\n${DIRECTIVE}\n`);
    writeFile(root, 'one/notes/sub/b.md', `---\nid: b1b2\n---\n${DIRECTIVE}\n`);
    writeFile(root, 'one/timeline/e.md', `---\nepochSeconds: 5\n---\n${DIRECTIVE}\n`);
    writeFile(root, 'two/timeline/e.md', `---\nepochSeconds: 5\n---\n${DIRECTIVE}\n`);
    writeFile(root, 'three/notes/a.md', '---\nid: a1b2\n---\nNothing here.\n');

    expect(countCampaignsUsingTrack(root, 'rp01')).toBe(2);
  });

  it('a campaign that only mentions the id outside a directive, or in a code block, is not counted', () => {
    const root = workspace();
    campaign(root, 'prose');
    campaign(root, 'code');
    writeFile(root, 'prose/notes/a.md', '---\nid: a1b2\n---\nThe track {{rp01. is handy.\n');
    writeFile(root, 'code/notes/a.md', `---\nid: a1b2\n---\n\`\`\`\n${DIRECTIVE}\n\`\`\`\n`);

    expect(countCampaignsUsingTrack(root, 'rp01')).toBe(0);
  });

  it('writes nothing', () => {
    const root = workspace();
    campaign(root, 'one');
    writeFile(root, 'one/notes/a.md', `---\nid: a1b2\n---\n${DIRECTIVE}\n`);
    const before = fs.readFileSync(path.join(root, 'one/notes/a.md'), 'utf-8');
    countCampaignsUsingTrack(root, 'rp01');
    expect(fs.readFileSync(path.join(root, 'one/notes/a.md'), 'utf-8')).toBe(before);
    expect(fs.readdirSync(root)).toEqual(['one']);
  });

  it('a campaign with only a timeline folder is still counted', () => {
    const root = workspace();
    campaign(root, 'one');
    writeFile(root, 'one/timeline/e.md', `---\nepochSeconds: 5\n---\n${DIRECTIVE}\n`);

    expect(countCampaignsUsingTrack(root, 'rp01')).toBe(1);
  });

  it('an unreadable campaign folder does not fail the count', () => {
    const root = workspace();
    campaign(root, 'bad');
    campaign(root, 'good');
    writeFile(root, 'bad/notes', 'a file where the notes folder should be');
    writeFile(root, 'good/notes/a.md', `---\nid: a1b2\n---\n${DIRECTIVE}\n`);
    vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(countCampaignsUsingTrack(root, 'rp01')).toBe(1);
  });

  it("stops reading a campaign's files after its first use", () => {
    const root = workspace();
    campaign(root, 'one');
    for (const name of ['a', 'b', 'c']) {
      writeFile(root, `one/notes/${name}.md`, `---\nid: ${name}1b2\n---\n${DIRECTIVE}\n`);
    }
    writeFile(root, 'one/timeline/e.md', `---\nepochSeconds: 5\n---\n${DIRECTIVE}\n`);
    const read = vi.mocked(fs.readFileSync);
    read.mockClear();

    expect(countCampaignsUsingTrack(root, 'rp01')).toBe(1);
    const reads = read.mock.calls.filter(([file]) =>
      String(file).includes(`${path.sep}one${path.sep}`),
    );
    expect(reads).toHaveLength(1);
  });
});
