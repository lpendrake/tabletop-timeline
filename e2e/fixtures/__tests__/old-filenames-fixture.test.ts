import { describe, it, expect, afterAll } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseMatter } from '../../../src/shared/matter.js';
import { LATEST_VERSION } from '../../../src/main/migration/registry.js';
import { eventIdInFilenamesMigration } from '../../../src/main/migration/migrations/0004-event-id-in-filenames.js';

// The old-filenames fixture is a campaign from before event ids were in event file names,
// for e2e/specs/event-filename-migration.spec.ts. These checks keep it old, and confirm the
// names that spec expects are the ones the real migration produces.
const FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'old-filenames');
// Mirrors the constants in e2e/specs/event-filename-migration.spec.ts (specs cannot import src).
const SPEC_RENAMED = ['4725-132-ev01-first-contract.md', '4725-132T143000-ev02-first-contract.md'];
const SPEC_NEW_ID_FILE = /^4725-140-([a-z0-9]{4})-no-id-yet\.md$/;
const MIGRATION_VERSION = eventIdInFilenamesMigration.targetVersion;

const tmpDirs: string[] = [];
afterAll(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
});

function eventFiles(dir: string): string[] {
  return fs
    .readdirSync(path.join(dir, 'timeline'))
    .filter((f) => f.endsWith('.md'))
    .sort();
}

describe('old-filenames fixture campaign', () => {
  it('is one version before the event-id file-name migration', () => {
    const settings = JSON.parse(fs.readFileSync(path.join(FIXTURE, 'settings.json'), 'utf-8'));
    expect(settings.version).toBe(MIGRATION_VERSION - 1);
    expect(MIGRATION_VERSION).toBeLessThanOrEqual(LATEST_VERSION);
  });

  it('has event file names without ids, and one event without an id at all', () => {
    const files = eventFiles(FIXTURE);
    expect(files).toEqual([
      '4725-132-first-contract.md',
      '4725-132T143000-first-contract.md',
      '4725-140-no-id-yet.md',
    ]);
    const ids = files.map(
      (f) => parseMatter(fs.readFileSync(path.join(FIXTURE, 'timeline', f), 'utf-8')).data.id,
    );
    expect(ids).toEqual(['ev01', 'ev02', undefined]);
  });

  it('migrates to the names the e2e spec expects', () => {
    const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'tti-old-filenames-'));
    tmpDirs.push(copy);
    fs.cpSync(FIXTURE, copy, { recursive: true });

    eventIdInFilenamesMigration.run(copy, () => {});

    const files = eventFiles(copy);
    expect(files.slice(0, 2)).toEqual(SPEC_RENAMED);
    expect(files).toHaveLength(3);
    const id = SPEC_NEW_ID_FILE.exec(files[2])?.[1];
    expect(id).toBeDefined();
    expect(
      parseMatter(fs.readFileSync(path.join(copy, 'timeline', files[2]), 'utf-8')).data.id,
    ).toBe(id);
  });
});
