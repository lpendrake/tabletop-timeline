import { describe, it, expect, vi, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn() },
  shell: { trashItem: vi.fn() },
}));

import { buildRelationshipIndex } from '../../../src/main/relationships-index.js';
import { getRelationshipsStore } from '../../../src/main/relationships-store.js';
import { LATEST_VERSION } from '../../../src/main/migration/registry.js';
import { buildNewFilename } from '../../../src/main/migration/migrations/0003-rename-event-files.js';
import { readTrackLibrary } from '../../../src/main/settings/relationship-tracks.js';
import { parseNote } from '../../../src/shared/frontmatter.js';
import {
  parseDirectives,
  interpretDirective,
  resolveTrack,
  validateTrackSpec,
} from '../../../src/shared/relationships/index.js';
import { WORKSPACE_MARKER } from '../../launch-plan.js';

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ID_RE = /^[a-z0-9]{4}$/;
// Track ids in the fixture's relationship-tracks.json.
const EXPECTED_CUSTOM_TRACK_IDS = ['cn01', 'ct01', 'or01'];

function subfolders(dir: string): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

function markdownFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return markdownFiles(full);
    return entry.name.endsWith('.md') ? [full] : [];
  });
}

const workspaceFixtures = subfolders(FIXTURES).filter((name) =>
  fs.existsSync(path.join(FIXTURES, name, WORKSPACE_MARKER)),
);

function campaignsOf(workspace: string): string[] {
  return subfolders(path.join(FIXTURES, workspace)).filter((name) =>
    fs.existsSync(path.join(FIXTURES, workspace, name, 'campaign.md')),
  );
}

afterEach(() => {
  getRelationshipsStore().clear();
});

describe('workspace fixtures', () => {
  it('fixture guard passes for every campaign in track-library (alpha and beta are both covered)', () => {
    expect(workspaceFixtures).toContain('track-library');
    expect(campaignsOf('track-library').sort()).toEqual(['alpha', 'beta']);
  });

  it('every folder in a workspace fixture is a campaign', () => {
    for (const workspace of workspaceFixtures) {
      expect(subfolders(path.join(FIXTURES, workspace)).sort(), workspace).toEqual(
        campaignsOf(workspace).sort(),
      );
    }
  });
});

describe('track-library fixture', () => {
  const root = path.join(FIXTURES, 'track-library');
  const library = readTrackLibrary(root);

  it('defines the three custom tracks and every one is a valid spec', () => {
    expect(library.custom.map((s) => s.id).sort()).toEqual(EXPECTED_CUSTOM_TRACK_IDS);
    for (const spec of library.custom) {
      expect(spec.id, spec.name).toMatch(ID_RE);
      expect(validateTrackSpec(spec), spec.name).toEqual({ ok: true });
      expect(resolveTrack(spec.id, library), spec.name).not.toBeNull();
    }
  });

  it('keeps the file shape the track library reader and writer share', () => {
    const file = JSON.parse(
      fs.readFileSync(path.join(root, 'relationship-tracks.json'), 'utf-8'),
    ) as Record<string, unknown>;
    expect(Object.keys(file).sort()).toEqual(['custom', 'deleted', 'optionAdditions']);
  });
});

describe.each(campaignsOf('track-library'))('track-library campaign %s', (campaign) => {
  const dir = path.join(FIXTURES, 'track-library', campaign);
  const library = readTrackLibrary(path.join(FIXTURES, 'track-library'));
  const notes = markdownFiles(path.join(dir, 'notes'));
  const events = markdownFiles(path.join(dir, 'timeline'));

  function readJson(rel: string): Record<string, unknown> {
    return JSON.parse(fs.readFileSync(path.join(dir, rel), 'utf-8')) as Record<string, unknown>;
  }

  function parsed(full: string) {
    return parseNote(fs.readFileSync(full, 'utf-8'), path.basename(full, '.md'));
  }

  it('has a campaign id and name, at the latest migration version', () => {
    const { frontmatter } = parseNote(
      fs.readFileSync(path.join(dir, 'campaign.md'), 'utf-8'),
      'campaign',
    );
    expect(frontmatter.id).toMatch(ID_RE);
    expect(readJson('settings.json').version).toBe(LATEST_VERSION);
    expect(typeof readJson('timeline/state.json').in_game_now_seconds).toBe('number');
  });

  it('every note and event already has the id, title and heading the app would otherwise write back', () => {
    expect(notes.length).toBeGreaterThan(0);
    expect(events.length).toBeGreaterThan(0);
    const ids = new Set<string>();
    for (const full of [...notes, ...events]) {
      const rel = path.relative(dir, full);
      const { frontmatter, needsWrite } = parsed(full);
      expect(needsWrite, `${rel} would be rewritten on open`).toBe(false);
      expect(frontmatter.id, `${rel} id`).toMatch(ID_RE);
      expect(ids.has(frontmatter.id), `${rel} duplicates id ${frontmatter.id}`).toBe(false);
      ids.add(frontmatter.id);
    }
  });

  it('every event filename carries the day of year of its epochSeconds', () => {
    for (const full of events) {
      const prefix = buildNewFilename(parsed(full).frontmatter.epochSeconds as number, '');
      expect(path.basename(full).startsWith(prefix), `${path.basename(full)} → ${prefix}`).toBe(
        true,
      );
    }
  });

  it('at least one finished cn01.change directive is in an event', () => {
    const found = events.flatMap((full) =>
      parseDirectives(fs.readFileSync(full, 'utf-8')).directives.filter(
        (d) => d.trackId === 'cn01' && d.actionKey === 'change',
      ),
    );
    expect(found.length).toBeGreaterThan(0);
  });

  it('every directive parses and interprets without problems', () => {
    const knownIds = new Set([...notes, ...events].map((full) => parsed(full).frontmatter.id));
    let count = 0;
    for (const full of [...notes, ...events]) {
      const rel = path.relative(dir, full);
      const { directives, errors } = parseDirectives(fs.readFileSync(full, 'utf-8'));
      expect(errors, `${rel} parse errors`).toEqual([]);
      for (const directive of directives) {
        const result = interpretDirective(directive, {
          resolveTrack: (id) => resolveTrack(id, library),
          isKnownNote: (id) => knownIds.has(id),
          undated: notes.includes(full),
        });
        expect(result.status, `${rel} ${directive.trackId}.${directive.actionKey}`).toBe('ok');
        count++;
      }
    }
    expect(count).toBeGreaterThan(0);
  });

  it('the relationship index builds with no invalid directives', () => {
    const noteIds = notes.map((full) => ({
      path: path.relative(dir, full).replace(/\\/g, '/'),
      id: parsed(full).frontmatter.id,
    }));
    buildRelationshipIndex(dir, library, noteIds);
    expect(getRelationshipsStore().invalid()).toEqual([]);
    expect(getRelationshipsStore().ledgers().length).toBeGreaterThan(0);
  });
});

describe('track-library campaign alpha', () => {
  const dir = path.join(FIXTURES, 'track-library', 'alpha');
  const all = (sub: string) =>
    markdownFiles(path.join(dir, sub)).flatMap(
      (full) => parseDirectives(fs.readFileSync(full, 'utf-8')).directives,
    );

  it('has a default reputation holder that is one of its notes', () => {
    const holder = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf-8'))
      .defaultReputationHolder as string;
    const ids = markdownFiles(path.join(dir, 'notes')).map(
      (full) => parseNote(fs.readFileSync(full, 'utf-8'), 'x').frontmatter.id,
    );
    expect(ids).toContain(holder);
  });

  it('covers the custom and built-in tracks the later specs need', () => {
    const inEvents = all('timeline').map((d) => `${d.trackId}.${d.actionKey}`);
    const inNotes = all('notes').map((d) => `${d.trackId}.${d.actionKey}`);
    expect(inEvents).toEqual(
      expect.arrayContaining(['cn01.change', 'or01.shift', 'ct01.gains', 'at01.shift']),
    );
    expect(inNotes).toEqual(expect.arrayContaining(['or01.set', 'at01.set']));
    const tie = all('timeline').find((d) => d.trackId === 'ct01');
    expect(tie?.tokens.find((t) => t.role === 'option')?.value).toBe('business-partner');
  });
});
