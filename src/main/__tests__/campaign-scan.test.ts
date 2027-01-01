import { describe, it, expect, afterEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn() },
  shell: { trashItem: vi.fn() },
}));

// vi.spyOn can't redefine a live ESM named export, so count reads by
// wrapping the real implementation instead.
let readFileSyncCalls = 0;
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  const countedReadFileSync = (...args: Parameters<typeof actual.readFileSync>) => {
    readFileSyncCalls++;
    return actual.readFileSync(...args);
  };
  return { ...actual, readFileSync: countedReadFileSync };
});

import { buildEntityIndex, summarizeSkipped } from '../entity-index.js';
import type { SkippedFile } from '../entity-index.js';
import { buildRelationshipIndex } from '../relationships-index.js';
import { getRelationshipsStore } from '../relationships-store.js';
import type { RelationshipFileInput } from '../relationships-store.js';

const EMPTY_LIBRARY = { custom: [], optionAdditions: {}, deleted: [] };

const NOTE_DIRECTIVE =
  "{{rp01.set Rep set: {holder:[[c3d4]]}'s rep with {observer:[[a1b2]]} is {value:5} — {reason:attacked}}}";
const EVENT_DIRECTIVE =
  '{{rp01.change Rep change: {amount:-2} {observer:[[a1b2]]} rep for {holder:[[c3d4]]} — {reason:attacked}}}';

const tmpDirs: string[] = [];

function campaign(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tti-campaign-scan-'));
  tmpDirs.push(dir);
  fs.mkdirSync(path.join(dir, 'notes'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'timeline'), { recursive: true });
  return dir;
}

function writeFile(campaignDir: string, relPath: string, content: string): void {
  const full = path.join(campaignDir, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf-8');
}

function seedCampaign(dir: string): void {
  writeFile(
    dir,
    'notes/hero.md',
    `---\nid: a1b2\ntitle: Hero\ntags:\n  - pc\n---\n\nA note about the hero.\n`,
  );
  writeFile(dir, 'notes/villain.md', `---\nid: c3d4\ntitle: Villain\n---\n\n${NOTE_DIRECTIVE}\n`);
  writeFile(
    dir,
    'timeline/0001-001-battle.md',
    `---\nid: ev01\ntitle: Battle of Dawn\nepochSeconds: 500\n---\n\n${EVENT_DIRECTIVE}\n`,
  );
}

function knownNotesFrom(entityIndex: ReturnType<typeof buildEntityIndex>) {
  return entityIndex.filter((e) => e.type === 'note').map((e) => ({ path: e.path, id: e.id }));
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
  tmpDirs.length = 0;
  getRelationshipsStore().clear();
  readFileSyncCalls = 0;
});

describe('campaign open reads each note and event once', () => {
  it('calls fs.readFileSync exactly once per file across the entity and relationship scans', () => {
    const dir = campaign();
    seedCampaign(dir);
    readFileSyncCalls = 0;

    const relationshipInputs: RelationshipFileInput[] = [];
    const entityIndex = buildEntityIndex(dir, undefined, relationshipInputs);
    const mdReadsAfterEntityScan = readFileSyncCalls;

    // Exactly one read per .md file (2 notes + 1 event) during the entity scan.
    expect(mdReadsAfterEntityScan).toBe(3);

    const knownNotes = knownNotesFrom(entityIndex);
    buildRelationshipIndex(dir, EMPTY_LIBRARY, knownNotes, undefined, relationshipInputs);

    // The relationship-index task derives everything from what the entity
    // scan already collected — no additional reads.
    expect(readFileSyncCalls).toBe(mdReadsAfterEntityScan);
  });

  it('produces the same entity index with or without relationship-input collection', () => {
    const dir = campaign();
    seedCampaign(dir);

    const plain = buildEntityIndex(dir);
    const relationshipInputs: RelationshipFileInput[] = [];
    const withCollection = buildEntityIndex(dir, undefined, relationshipInputs);

    expect(withCollection).toEqual(plain);
  });

  it("builds an identical relationship store from the entity scan's collected inputs as from a fresh disk scan", () => {
    const dir = campaign();
    seedCampaign(dir);

    // Path A: single combined scan (what campaign:open now does).
    const relationshipInputs: RelationshipFileInput[] = [];
    const entityIndex = buildEntityIndex(dir, undefined, relationshipInputs);
    const knownNotes = knownNotesFrom(entityIndex);
    const summaryFromScan = buildRelationshipIndex(
      dir,
      EMPTY_LIBRARY,
      knownNotes,
      undefined,
      relationshipInputs,
    );
    const ledgersFromScan = getRelationshipsStore().ledgers();
    const invalidFromScan = getRelationshipsStore().invalid();
    getRelationshipsStore().clear();

    // Path B: the old standalone scan, reading the campaign itself.
    const summaryFromDisk = buildRelationshipIndex(dir, EMPTY_LIBRARY, knownNotes);
    const ledgersFromDisk = getRelationshipsStore().ledgers();
    const invalidFromDisk = getRelationshipsStore().invalid();

    expect(summaryFromScan).toBe(summaryFromDisk);
    expect(ledgersFromScan).toEqual(ledgersFromDisk);
    expect(invalidFromScan).toEqual(invalidFromDisk);
  });

  it('collects relationship inputs matching readRelationshipFileInput for the same files', async () => {
    const dir = campaign();
    seedCampaign(dir);
    const { readRelationshipFileInput } = await import('../relationships-index.js');

    const relationshipInputs: RelationshipFileInput[] = [];
    buildEntityIndex(dir, undefined, relationshipInputs);

    const byPath = new Map(relationshipInputs.map((i) => [i.path, i]));
    expect(byPath.get('notes/hero.md')).toEqual(readRelationshipFileInput(dir, 'notes/hero.md'));
    expect(byPath.get('notes/villain.md')).toEqual(
      readRelationshipFileInput(dir, 'notes/villain.md'),
    );
    expect(byPath.get('timeline/0001-001-battle.md')).toEqual(
      readRelationshipFileInput(dir, 'timeline/0001-001-battle.md'),
    );
  });
});

describe('campaign scan with unreadable files', () => {
  it('campaign scan skips a note with a JavaScript header and still loads the others', () => {
    const dir = campaign();
    seedCampaign(dir);
    const marker = '__matterPwned';
    const evilPath = 'notes/evil.md';
    const evilContent = `---js\n(globalThis.${marker} = true, { id: "e0e0", title: "Evil" })\n---\n\nBody\n`;
    writeFile(dir, evilPath, evilContent);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    const relationshipInputs: RelationshipFileInput[] = [];
    const entityIndex = buildEntityIndex(dir, undefined, relationshipInputs);

    expect(entityIndex.map((e) => e.id).sort()).toEqual(['a1b2', 'c3d4', 'ev01']);
    expect(relationshipInputs).toHaveLength(3);
    expect(consoleError).toHaveBeenCalledTimes(1);

    // The standalone relationship scan skips it too.
    getRelationshipsStore().clear();
    buildRelationshipIndex(dir, EMPTY_LIBRARY, knownNotesFrom(entityIndex));

    expect(consoleError).toHaveBeenCalledTimes(2);
    expect(
      getRelationshipsStore()
        .ledgers()
        .flatMap((l) => l.deltas.map((d) => d.declaredIn.path))
        .sort(),
    ).toEqual(['notes/villain.md', 'timeline/0001-001-battle.md']);
    expect((globalThis as Record<string, unknown>)[marker]).toBeUndefined();
    expect(fs.readFileSync(path.join(dir, evilPath), 'utf-8')).toBe(evilContent);
  });

  it('a ---constructor header does not rewrite the note', () => {
    const dir = campaign();
    seedCampaign(dir);
    const content = '---constructor\ntitle: Odd\n---\n\nBody\n';
    writeFile(dir, 'notes/odd.md', content);
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const entityIndex = buildEntityIndex(dir);

    expect(entityIndex.map((e) => e.id).sort()).toEqual(['a1b2', 'c3d4', 'ev01']);
    expect(fs.readFileSync(path.join(dir, 'notes/odd.md'), 'utf-8')).toBe(content);
  });

  it('the campaign-loaded summary names files that were skipped', () => {
    const dir = campaign();
    seedCampaign(dir);
    writeFile(dir, 'notes/evil.md', '---js\n({ id: "e0e0" })\n---\n\nBody\n');
    writeFile(dir, 'timeline/0002-002-bad.md', '---\ntitle: Foo: Bar\n---\n\nBody\n');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const ticks: number[] = [];

    const skipped: SkippedFile[] = [];
    buildEntityIndex(dir, (completed) => ticks.push(completed), undefined, skipped);

    expect(ticks).toEqual([1, 2, 3, 4, 5]);
    expect(skipped.map((f) => f.path).sort()).toEqual([
      'notes/evil.md',
      'timeline/0002-002-bad.md',
    ]);
    expect(summarizeSkipped([skipped.find((f) => f.path === 'notes/evil.md')!])).toBe(
      '1 file skipped:\nnotes/evil.md (Unsupported front matter language: js)',
    );
    expect(summarizeSkipped(skipped)).toBe(
      [
        '2 files skipped:',
        'notes/evil.md (Unsupported front matter language: js)',
        'timeline/0002-002-bad.md (incomplete explicit mapping pair; a key node is missed; or followed by a non-tabulated empty line at line 2, column 11)',
      ].join('\n'),
    );
    expect(summarizeSkipped([])).toBeUndefined();
  });

  it('an event that fails strict YAML is still indexed and is not reported as skipped', () => {
    const dir = campaign();
    seedCampaign(dir);
    writeFile(
      dir,
      'timeline/0002-002-dated.md',
      '---\nid: ev02\ntitle: Dated\nwhen: !!timestamp 2020-01-01\n---\n\nBody\n',
    );
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    const skipped: SkippedFile[] = [];
    const relationshipInputs: RelationshipFileInput[] = [];
    const entityIndex = buildEntityIndex(dir, undefined, relationshipInputs, skipped);

    expect(entityIndex.map((e) => e.id)).toContain('ev02');
    expect(skipped).toEqual([]);
    expect(consoleError.mock.calls.map((c) => String(c[0]))).toEqual([
      'Could not read relationships from timeline/0002-002-dated.md:',
    ]);
    expect(relationshipInputs.map((i) => i.path)).not.toContain('timeline/0002-002-dated.md');
  });
});
