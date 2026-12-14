import { describe, it, expect, afterEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { parseMatter } from '../../../../shared/matter.js';
import { MATTER_OPTS } from '../../../matter-opts.js';
import {
  GREGORIAN_ID,
  createCalendar,
  golarionSpec,
  resolveCalendar,
} from '../../../../shared/calendar/index.js';
import { t } from '../../../../shared/i18n/index.js';

// Lets a test make the Nth rename or atomic write throw, as a crash or IO error would.
const failures = vi.hoisted(() => ({ renameCall: -1, writeCall: -1, renames: 0, writes: 0 }));
vi.mock('../../../safe-file-ops.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../safe-file-ops.js')>();
  return {
    renameWithoutOverwrite: (from: string, to: string) => {
      if (failures.renames++ === failures.renameCall) throw new Error('simulated rename failure');
      return real.renameWithoutOverwrite(from, to);
    },
    writeFileAtomic: (file: string, content: string) => {
      if (failures.writes++ === failures.writeCall) throw new Error('simulated write failure');
      real.writeFileAtomic(file, content);
    },
  };
});

const { eventIdInFilenamesMigration, withIdLine, idForFile } = await import(
  '../0004-event-id-in-filenames.js'
);

const cal = createCalendar(golarionSpec);
const tmpDirs: string[] = [];

afterEach(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
  tmpDirs.length = 0;
  Object.assign(failures, { renameCall: -1, writeCall: -1, renames: 0, writes: 0 });
  vi.restoreAllMocks();
});

function campaign(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tti-0004-test-'));
  tmpDirs.push(dir);
  fs.mkdirSync(path.join(dir, 'timeline'), { recursive: true });
  return dir;
}

function seconds(date: string): number {
  return cal.toEpochSeconds(cal.tryParse(date)!);
}

/** Writes raw text to `timeline/<filename>` and returns it. */
function put(dir: string, filename: string, raw: string): string {
  fs.writeFileSync(path.join(dir, 'timeline', filename), raw, 'utf-8');
  return raw;
}

function eventText(fields: Record<string, string | number>, body = ''): string {
  const lines = Object.entries(fields).map(([k, v]) => `${k}: ${v}`);
  return `---\n${lines.join('\n')}\n---\n${body}`;
}

/** Every file in timeline/, name → content. */
function snapshot(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of fs.readdirSync(path.join(dir, 'timeline')).sort()) {
    out[f] = fs.readFileSync(path.join(dir, 'timeline', f), 'utf-8');
  }
  return out;
}

function run(dir: string): string {
  return eventIdInFilenamesMigration.run(dir, () => {}) as string;
}

describe('0004-event-id-in-filenames migration', () => {
  it('renames an old-format file to <date>-<id>-<slug>.md and keeps its content byte for byte', () => {
    const dir = campaign();
    const raw = put(
      dir,
      '4725-132-first-contract.md',
      eventText(
        { title: 'First Contract', epochSeconds: seconds('4725-05-12'), id: 'ev01' },
        '# First Contract\n\nBody.\n',
      ),
    );

    const summary = run(dir);

    expect(snapshot(dir)).toEqual({ '4725-132-ev01-first-contract.md': raw });
    expect(summary).toBe(t('main:migrations.eventIdInFilenames.renamed', { count: 1 }));
  });

  it('keeps the time in the name of a timed event', () => {
    const dir = campaign();
    put(
      dir,
      '4725-132T143000-first-contract.md',
      eventText({
        title: 'First Contract',
        epochSeconds: seconds('4725-05-12T14:30:00'),
        id: 'ev02',
      }),
    );

    run(dir);

    expect(Object.keys(snapshot(dir))).toEqual(['4725-132T143000-ev02-first-contract.md']);
  });

  it('gives two same-titled events at the same moment different names', () => {
    const dir = campaign();
    const at = seconds('4725-05-12T14:30:00');
    put(dir, 'a.md', eventText({ title: 'Same', epochSeconds: at, id: 'aaaa' }));
    put(dir, 'b.md', eventText({ title: 'Same', epochSeconds: at, id: 'bbbb' }));

    run(dir);

    expect(Object.keys(snapshot(dir))).toEqual([
      '4725-132T143000-aaaa-same.md',
      '4725-132T143000-bbbb-same.md',
    ]);
  });

  it('slugs the body H1 in preference to the frontmatter title, as the editor does', () => {
    const dir = campaign();
    put(
      dir,
      '4725-132-old.md',
      eventText(
        { title: 'Old', epochSeconds: seconds('4725-05-12'), id: 'ev01' },
        '\n# New Title\n',
      ),
    );

    run(dir);

    expect(Object.keys(snapshot(dir))).toEqual(['4725-132-ev01-new-title.md']);
  });

  it('uses the campaign calendar for the date part', () => {
    const dir = campaign();
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ calendar: GREGORIAN_ID }));
    const gregorian = createCalendar(resolveCalendar(GREGORIAN_ID));
    const at = gregorian.toEpochSeconds(gregorian.tryParse('2024-03-01')!);
    put(dir, 'x.md', eventText({ title: 'Leap', epochSeconds: at, id: 'ev01' }));

    run(dir);

    // 2024 is a Gregorian leap year: 31 + 29 + 1 = day 61.
    expect(Object.keys(snapshot(dir))).toEqual(['2024-061-ev01-leap.md']);
  });

  describe('missing id', () => {
    it('adds a new id as the last front matter line, keeping comments and formatting', () => {
      const dir = campaign();
      const raw = put(
        dir,
        '4725-132-first-contract.md',
        `---\n# a comment the user wrote\ntitle:   First Contract\nepochSeconds: ${seconds('4725-05-12')}\ntags: [a, b]\n---\n# First Contract\n`,
      );

      const summary = run(dir);

      const files = snapshot(dir);
      const [name] = Object.keys(files);
      const id = String(parseMatter(files[name], MATTER_OPTS).data.id);
      expect(id).toMatch(/^[a-z0-9]{4}$/);
      expect(name).toBe(`4725-132-${id}-first-contract.md`);
      expect(files[name]).toBe(raw.replace('tags: [a, b]\n', `tags: [a, b]\nid: ${id}\n`));
      expect(summary).toContain(t('main:migrations.eventIdInFilenames.idsAdded', { count: 1 }));
    });

    it('picks an id no note or event in the campaign already uses', () => {
      const dir = campaign();
      const derived = idForFile('x.md', new Set());
      fs.mkdirSync(path.join(dir, 'notes', 'npcs'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'notes', 'npcs', 'a.md'),
        `---\nid: ${derived}\ntitle: A\n---\n`,
      );
      put(dir, 'x.md', eventText({ title: 'X', epochSeconds: seconds('4725-05-12') }));

      run(dir);

      const [name] = Object.keys(snapshot(dir));
      expect(name).toMatch(/^4725-132-[a-z0-9]{4}-x\.md$/);
      expect(name).not.toContain(derived);
    });

    it('derives the same id from the same old file name, so synced devices agree', () => {
      const first = campaign();
      const second = campaign();
      for (const dir of [first, second]) {
        put(dir, '4725-132-x.md', eventText({ title: 'X', epochSeconds: seconds('4725-05-12') }));
        run(dir);
      }
      expect(Object.keys(snapshot(first))).toEqual(Object.keys(snapshot(second)));
      expect(idForFile('4725-132-x.md', new Set())).toMatch(/^[a-z0-9]{4}$/);
    });

    it('gives events without ids distinct ids', () => {
      const dir = campaign();
      const at = seconds('4725-05-12');
      put(dir, 'a.md', eventText({ title: 'Same', epochSeconds: at }));
      put(dir, 'b.md', eventText({ title: 'Same', epochSeconds: at }));

      run(dir);

      const ids = Object.values(snapshot(dir)).map((raw) => parseMatter(raw, MATTER_OPTS).data.id);
      expect(new Set(ids).size).toBe(2);
    });

    it('quotes an id that YAML would read as a number', () => {
      const withId = withIdLine('---\ntitle: X\n---\nbody\n', '0012');
      expect(withId).toBe("---\ntitle: X\nid: '0012'\n---\nbody\n");
      expect(parseMatter(withId!, MATTER_OPTS).data.id).toBe('0012');
    });

    it('keeps CRLF line endings', () => {
      expect(withIdLine('---\r\ntitle: X\r\n---\r\nbody\r\n', 'ab12')).toBe(
        '---\r\ntitle: X\r\nid: ab12\r\n---\r\nbody\r\n',
      );
    });

    it('adds an id to empty front matter', () => {
      expect(withIdLine('---\n---\nbody', 'ab12')).toBe('---\nid: ab12\n---\nbody');
    });

    it('fills in an empty id key rather than adding a second one', () => {
      for (const empty of ['id:', 'id: ~', 'id: null', "id: ''", 'id: "" # to do']) {
        expect(withIdLine(`---\ntitle: X\n${empty}\nmore: 1\n---\n`, 'ab12')).toBe(
          '---\ntitle: X\nid: ab12\nmore: 1\n---\n',
        );
      }
      const dir = campaign();
      put(dir, 'x.md', `---\ntitle: X\nepochSeconds: ${seconds('4725-05-12')}\nid: null\n---\n`);

      run(dir);

      const [name] = Object.keys(snapshot(dir));
      const id = String(parseMatter(snapshot(dir)[name], MATTER_OPTS).data.id);
      expect(name).toBe(`4725-132-${id}-x.md`);
    });

    it('leaves a JSON header alone and reports the file', () => {
      expect(withIdLine('---json\n{"title": "X"}\n---\n', 'ab12')).toBeNull();

      const dir = campaign();
      const raw = put(
        dir,
        'x.md',
        `---json\n{"title": "X", "epochSeconds": ${seconds('4725-05-12')}}\n---\n`,
      );
      const summary = run(dir);
      expect(snapshot(dir)).toEqual({ 'x.md': raw });
      expect(summary).toContain(
        t('main:migrations.eventIdInFilenames.skipped.idNotAdded', { filename: 'x.md' }),
      );
    });
  });

  describe('idempotency', () => {
    it('leaves a file already in the new format alone, even with a stale slug', () => {
      const dir = campaign();
      const raw = put(
        dir,
        '4725-132-ev01-old-title.md',
        eventText({ title: 'New Title', epochSeconds: seconds('4725-05-12'), id: 'ev01' }),
      );
      const before = fs.statSync(path.join(dir, 'timeline', '4725-132-ev01-old-title.md')).mtimeMs;

      expect(run(dir)).toBe(t('main:migrations.noChanges'));

      expect(snapshot(dir)).toEqual({ '4725-132-ev01-old-title.md': raw });
      expect(fs.statSync(path.join(dir, 'timeline', '4725-132-ev01-old-title.md')).mtimeMs).toBe(
        before,
      );
    });

    it('changes nothing the second time it runs', () => {
      const dir = campaign();
      put(
        dir,
        '4725-132-a.md',
        eventText({ title: 'A', epochSeconds: seconds('4725-05-12'), id: 'aaaa' }),
      );
      put(dir, '4725-133-b.md', eventText({ title: 'B', epochSeconds: seconds('4725-05-13') }));
      put(dir, 'bad.md', '---\ntitle: [unclosed\n---\n');

      run(dir);
      const once = snapshot(dir);
      const logOnce = fs.readFileSync(
        path.join(dir, 'migration-log', '0004-event-id-in-filenames.log.json'),
        'utf-8',
      );
      run(dir);

      expect(snapshot(dir)).toEqual(once);
      expect(
        fs.readFileSync(
          path.join(dir, 'migration-log', '0004-event-id-in-filenames.log.json'),
          'utf-8',
        ),
      ).toBe(logOnce);
    });
  });

  describe('never loses data', () => {
    it('leaves unparseable files untouched and reports them', () => {
      const dir = campaign();
      const raw = put(dir, 'bad.md', '---\ntitle: [unclosed\n---\nbody');

      const summary = run(dir);

      expect(snapshot(dir)).toEqual({ 'bad.md': raw });
      expect(summary).toContain('bad.md');
      expect(summary).toContain(
        t('main:migrations.eventIdInFilenames.skippedHeading', { count: 1 }),
      );
    });

    it('leaves a file without front matter or without a date untouched and reports it', () => {
      const dir = campaign();
      const plain = put(dir, 'plain.md', '# Just a note\n');
      const undated = put(dir, 'undated.md', '---\ntitle: X\nid: ab12\n---\n');

      const summary = run(dir);

      expect(snapshot(dir)).toEqual({ 'plain.md': plain, 'undated.md': undated });
      expect(summary).toContain(
        t('main:migrations.eventIdInFilenames.skipped.noDate', { filename: 'plain.md' }),
      );
      expect(summary).toContain(
        t('main:migrations.eventIdInFilenames.skipped.noDate', { filename: 'undated.md' }),
      );
    });

    it('leaves a file whose id cannot go in a file name untouched and reports it', () => {
      const dir = campaign();
      const raw = put(
        dir,
        'x.md',
        eventText({ title: 'X', epochSeconds: seconds('4725-05-12'), id: '"a b"' }),
      );

      const summary = run(dir);

      expect(snapshot(dir)).toEqual({ 'x.md': raw });
      expect(summary).toContain(
        t('main:migrations.eventIdInFilenames.skipped.unsafeId', { filename: 'x.md', id: 'a b' }),
      );
    });

    it('never overwrites an existing file with the target name, and reports it', () => {
      const dir = campaign();
      const old = put(
        dir,
        '4725-132-x.md',
        eventText({ title: 'X', epochSeconds: seconds('4725-05-12'), id: 'dupe' }),
      );
      // A second file with the same id, date and title already has the new name.
      const taken = put(
        dir,
        '4725-132-dupe-x.md',
        eventText({ title: 'X', epochSeconds: seconds('4725-05-12'), id: 'dupe' }, 'the other one'),
      );

      const summary = run(dir);

      expect(snapshot(dir)).toEqual({ '4725-132-x.md': old, '4725-132-dupe-x.md': taken });
      expect(summary).toContain(
        t('main:migrations.eventIdInFilenames.skipped.targetExists', {
          filename: '4725-132-x.md',
          target: '4725-132-dupe-x.md',
        }),
      );
    });

    it('treats a target that differs only in case as taken (case-insensitive file systems)', () => {
      const dir = campaign();
      const old = put(
        dir,
        '4725-132-x.md',
        eventText({ title: 'X', epochSeconds: seconds('4725-05-12'), id: 'ab12' }),
      );
      const upper = put(dir, '4725-132-AB12-X.md', 'someone else');
      // On a case-sensitive file system the two names are free to coexist; simulate a
      // case-insensitive one by making the lower-case target resolve to the upper-case file.
      fs.linkSync(
        path.join(dir, 'timeline', '4725-132-AB12-X.md'),
        path.join(dir, 'timeline', '4725-132-ab12-x.md'),
      );

      run(dir);

      const files = snapshot(dir);
      expect(files['4725-132-x.md']).toBe(old);
      expect(files['4725-132-AB12-X.md']).toBe(upper);
    });

    it('reports ids used by more than one event file, renaming each without loss', () => {
      const dir = campaign();
      put(
        dir,
        '4725-132-a.md',
        eventText({ title: 'A', epochSeconds: seconds('4725-05-12'), id: 'dupe' }),
      );
      put(
        dir,
        '4725-133-b.md',
        eventText({ title: 'B', epochSeconds: seconds('4725-05-13'), id: 'dupe' }),
      );

      const summary = run(dir);

      expect(Object.keys(snapshot(dir))).toEqual(['4725-132-dupe-a.md', '4725-133-dupe-b.md']);
      expect(summary).toContain(
        t('main:migrations.eventIdInFilenames.sharedId', {
          id: 'dupe',
          files: '4725-132-dupe-a.md, 4725-133-dupe-b.md',
        }),
      );
    });

    it('ignores notes and files the timeline does not list', () => {
      const dir = campaign();
      fs.mkdirSync(path.join(dir, 'notes'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'notes', 'n.md'), '---\ntitle: N\n---\n');
      put(dir, 'has space.md', eventText({ title: 'X', epochSeconds: seconds('4725-05-12') }));

      expect(run(dir)).toBe(t('main:migrations.noChanges'));
      expect(Object.keys(snapshot(dir))).toEqual(['has space.md']);
      expect(fs.readFileSync(path.join(dir, 'notes', 'n.md'), 'utf-8')).toBe(
        '---\ntitle: N\n---\n',
      );
    });

    it('a file-system error on one file is reported, and every other file is still migrated', () => {
      const dir = campaign();
      const originals: Record<string, string> = {};
      for (const [name, day, id] of [
        ['4725-132-a.md', '4725-05-12', 'aaaa'],
        ['4725-133-b.md', '4725-05-13', 'bbbb'],
        ['4725-134-c.md', '4725-05-14', 'cccc'],
      ] as const) {
        originals[name] = put(
          dir,
          name,
          eventText({ title: name.slice(9, 10), epochSeconds: seconds(day), id }),
        );
      }
      failures.renameCall = 1; // the second rename throws, as a locked file would

      const summary = run(dir);

      expect(snapshot(dir)).toEqual({
        '4725-132-aaaa-a.md': originals['4725-132-a.md'],
        '4725-133-b.md': originals['4725-133-b.md'],
        '4725-134-cccc-c.md': originals['4725-134-c.md'],
      });
      expect(summary).toContain(
        t('main:migrations.eventIdInFilenames.skipped.ioError', {
          filename: '4725-133-b.md',
          detail: 'simulated rename failure',
        }),
      );

      // A run once the file is free again (e.g. after the version was reset) finishes the job.
      run(dir);
      expect(Object.keys(snapshot(dir))).toEqual([
        '4725-132-aaaa-a.md',
        '4725-133-bbbb-b.md',
        '4725-134-cccc-c.md',
      ]);
    });

    it('a failure between adding an id and renaming keeps that id on the next run', () => {
      const dir = campaign();
      put(dir, '4725-132-a.md', eventText({ title: 'A', epochSeconds: seconds('4725-05-12') }));
      failures.renameCall = 0;

      run(dir);
      const [stillOld] = Object.keys(snapshot(dir));
      expect(stillOld).toBe('4725-132-a.md');
      const id = String(parseMatter(snapshot(dir)[stillOld], MATTER_OPTS).data.id);

      run(dir);
      expect(Object.keys(snapshot(dir))).toEqual([`4725-132-${id}-a.md`]);
    });

    it('a failure while adding an id leaves the file exactly as it was, with no temporary file', () => {
      const dir = campaign();
      const raw = put(
        dir,
        '4725-132-a.md',
        eventText({ title: 'A', epochSeconds: seconds('4725-05-12') }),
      );
      failures.writeCall = 0;

      const summary = run(dir);

      expect(snapshot(dir)).toEqual({ '4725-132-a.md': raw });
      expect(summary).toContain('4725-132-a.md');
    });

    it('a 64-character hand-written id and a long title still give a name the disk accepts', () => {
      const dir = campaign();
      const long = 'a'.repeat(250);
      put(
        dir,
        'a.md',
        eventText({ title: long, epochSeconds: seconds('4725-05-12'), id: 'x'.repeat(64) }),
      );
      put(dir, 'b.md', eventText({ title: 'B', epochSeconds: seconds('4725-05-12'), id: 'bbbb' }));

      run(dir);

      // The slug is capped at 60 and the id at 64 characters, so even this name fits.
      expect(Object.keys(snapshot(dir))).toEqual([
        '4725-132-bbbb-b.md',
        `4725-132-${'x'.repeat(64)}-${'a'.repeat(60)}.md`,
      ]);
    });

    it('reports a date that is present but empty as no date', () => {
      const dir = campaign();
      const raw = put(dir, 'x.md', '---\ntitle: X\nid: ab12\nepochSeconds:\n---\n');
      const summary = run(dir);
      expect(snapshot(dir)).toEqual({ 'x.md': raw });
      expect(summary).toContain(
        t('main:migrations.eventIdInFilenames.skipped.noDate', { filename: 'x.md' }),
      );
    });

    it('keeps the year of an intercalary day in a custom calendar', () => {
      const dir = campaign();
      const spec = {
        ...golarionSpec,
        id: 'with-festival',
        intercalary: [{ name: 'Festival', afterMonthIndex: 1, participatesInWeek: true }],
      };
      fs.writeFileSync(path.join(dir, 'calendars.json'), JSON.stringify([spec]));
      fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ calendar: spec.id }));
      const custom = createCalendar(resolveCalendar(spec.id, [spec]));
      const at = custom.toEpochSeconds({
        kind: 'intercalary',
        year: 4725,
        intercalaryIndex: 0,
        hour: 0,
        minute: 0,
        second: 0,
      });
      put(dir, 'x.md', eventText({ title: 'Feast', epochSeconds: at, id: 'ab12' }));

      run(dir);

      const [name] = Object.keys(snapshot(dir));
      expect(name).toMatch(/^4725-\d{3}-ab12-feast\.md$/);
    });
  });

  it('still counts and reports a rename when the migration log cannot be written', () => {
    const dir = campaign();
    fs.writeFileSync(path.join(dir, 'migration-log'), 'a file in the way');
    put(
      dir,
      '4725-132-x.md',
      eventText({ title: 'X', epochSeconds: seconds('4725-05-12'), id: 'ab12' }),
    );
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const summary = run(dir);

    expect(Object.keys(snapshot(dir))).toEqual(['4725-132-ab12-x.md']);
    expect(summary).toBe(t('main:migrations.eventIdInFilenames.renamed', { count: 1 }));
  });

  it('does not stop when the notes folder cannot be listed', () => {
    const dir = campaign();
    fs.writeFileSync(path.join(dir, 'notes'), 'not a folder');
    put(dir, '4725-132-x.md', eventText({ title: 'X', epochSeconds: seconds('4725-05-12') }));
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    run(dir);

    expect(Object.keys(snapshot(dir))[0]).toMatch(/^4725-132-[a-z0-9]{4}-x\.md$/);
  });

  it('reports a date absurdly far before the epoch as no date instead of hanging', () => {
    const dir = campaign();
    const raw = put(dir, 'x.md', eventText({ title: 'X', epochSeconds: '-1e300', id: 'ab12' }));

    const summary = run(dir);

    expect(snapshot(dir)).toEqual({ 'x.md': raw });
    expect(summary).toContain(
      t('main:migrations.eventIdInFilenames.skipped.noDate', { filename: 'x.md' }),
    );
  });

  it('reports a date absurdly far after the epoch as no date', () => {
    const dir = campaign();
    const raw = put(dir, 'x.md', eventText({ title: 'X', epochSeconds: '1e300', id: 'ab12' }));

    run(dir);

    expect(snapshot(dir)).toEqual({ 'x.md': raw });
  });

  it('logs every id it adds and every rename', () => {
    const dir = campaign();
    put(dir, '4725-132-a.md', eventText({ title: 'A', epochSeconds: seconds('4725-05-12') }));

    run(dir);

    const lines = fs
      .readFileSync(path.join(dir, 'migration-log', '0004-event-id-in-filenames.log.json'), 'utf-8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l));
    const id = lines[0].addId.id;
    expect(lines).toEqual([
      { addId: { path: 'timeline/4725-132-a.md', id } },
      {
        renameFile: {
          oldPath: 'timeline/4725-132-a.md',
          newPath: `timeline/4725-132-${id}-a.md`,
        },
      },
    ]);
  });

  it('reports progress once per event file', () => {
    const dir = campaign();
    put(dir, 'a.md', eventText({ title: 'A', epochSeconds: seconds('4725-05-12'), id: 'aaaa' }));
    put(dir, 'b.md', 'not front matter');
    const ticks: Array<[number, number]> = [];

    eventIdInFilenamesMigration.run(dir, (c, total) => ticks.push([c, total]));

    expect(ticks).toEqual([
      [1, 2],
      [2, 2],
    ]);
  });
});
