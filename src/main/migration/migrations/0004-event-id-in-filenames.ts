import * as fs from 'node:fs';
import * as path from 'node:path';
import yaml from 'js-yaml';
import { t } from '../../../shared/i18n/index.js';
import { parseMatter } from '../../../shared/matter.js';
import { extractH1, frontmatterId } from '../../../shared/frontmatter.js';
import { generateShortId } from '../../../shared/ids.js';
import {
  GOLARION_ID,
  createCalendar,
  resolveCalendar,
  type Calendar,
} from '../../../shared/calendar/index.js';
import {
  SAFE_EVENT_FILENAME_RE,
  buildEventFilename,
  hasIdInEventFilename,
  isFilenameSafeId,
} from '../../../shared/event-filename.js';
import { MATTER_OPTS } from '../../matter-opts.js';
import { getCampaignCalendar } from '../../settings/calendar-settings.js';
import { listCustomCalendars } from '../../settings/custom-calendars.js';
import { renameWithoutOverwrite, writeFileAtomic } from '../../safe-file-ops.js';
import { markdownFilesUnder } from '../../markdown-files.js';
import { summarizeList } from '../../campaign-loader.js';
import type { Migration } from '../migration.js';
import { appendMigrationLog } from '../migration-log.js';

const LOG_NAME = '0004-event-id-in-filenames';
const EVENTS_SUBDIR = 'timeline';
const NOTES_SUBDIR = 'notes';
const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';
const ID_LENGTH = 4;

/** Why an event file was left without its new name. */
type SkipReason =
  | { kind: 'unparseable'; detail: string }
  | { kind: 'noDate' }
  | { kind: 'unsafeId'; id: string }
  | { kind: 'idNotAdded' }
  | { kind: 'targetExists'; target: string }
  | { kind: 'ioError'; detail: string };

interface Skipped {
  filename: string;
  reason: SkipReason;
}

/** What happened to one event file. */
interface FileOutcome {
  /** The file's id after the migration, when it has one. */
  id: string | null;
  /** The file's name after the migration. */
  filename: string;
  idAdded: boolean;
  renamed: boolean;
  skip?: SkipReason;
}

interface RunContext {
  campaignPath: string;
  eventsDir: string;
  cal: Calendar;
  /** Every id in use in the campaign; grows as ids are added. */
  knownIds: Set<string>;
}

/**
 * Appends to the migration log. The log is a record, not part of the change:
 * failing to write it (a read-only folder, a file in the way) never undoes or
 * hides a change already made to an event file.
 */
function logAction(campaignPath: string, entry: Parameters<typeof appendMigrationLog>[2]): void {
  try {
    appendMigrationLog(campaignPath, LOG_NAME, entry);
  } catch (error) {
    console.warn('Could not write the migration log:', error);
  }
}

/** The calendar the timeline uses for this campaign, resolved the same way the renderer does. */
function campaignCalendar(campaignPath: string): Calendar {
  const id = getCampaignCalendar(campaignPath) ?? GOLARION_ID;
  return createCalendar(resolveCalendar(id, listCustomCalendars(campaignPath)));
}

/** Ids already used by notes and events, so a generated id is unique across the campaign. */
function collectKnownIds(campaignPath: string): Set<string> {
  const ids = new Set<string>();
  const files: string[] = [];
  for (const sub of [NOTES_SUBDIR, EVENTS_SUBDIR]) {
    try {
      files.push(...markdownFilesUnder(path.join(campaignPath, sub)));
    } catch (error) {
      // An unlistable folder adds no ids; a generated id can only clash with an id
      // in a file nobody can read, and the migration itself must not stop the open.
      console.warn(`Could not list ${sub} while collecting ids:`, error);
    }
  }
  for (const file of files) {
    try {
      const id = frontmatterId(parseMatter(fs.readFileSync(file, 'utf-8'), MATTER_OPTS).data);
      if (id) ids.add(id);
    } catch {
      // An unreadable file contributes no id; unreadable events are reported below.
    }
  }
  return ids;
}

/**
 * A 4-character id derived from an event's old file name (FNV-1a hash), so two
 * devices that migrate the same synced campaign give an id-less event the same
 * id. Falls back to a random unused id when the derived one is already in use.
 */
export function idForFile(filename: string, knownIds: ReadonlySet<string>): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < filename.length; i++) {
    hash ^= filename.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  let id = '';
  for (let i = 0; i < ID_LENGTH; i++) {
    id += ID_CHARS[hash % ID_CHARS.length];
    hash = Math.floor(hash / ID_CHARS.length);
  }
  return knownIds.has(id) ? generateShortId(knownIds) : id;
}

/** An `id:` line with no value (`id:`, `id: ~`, `id: null`, `id: ''`), optionally followed by a comment. */
const EMPTY_ID_LINE_RE = /^id:[ \t]*(?:~|null|Null|NULL|''|"")?[ \t]*(?:#.*)?$/m;

/**
 * `raw` with `id: <id>` in its YAML front matter — replacing an empty `id:`
 * line, else added as the last line — keeping every other byte (comments, key
 * order, formatting) as it was. Returns `null` when the result would not read
 * back as the same front matter plus the id, e.g. a JSON header.
 */
export function withIdLine(raw: string, id: string): string | null {
  // Only a plain `---` opener: `---json` and other header languages are left alone.
  const open = /^---[ \t]*\r?\n/.exec(raw);
  if (!open) return null;
  const afterOpen = raw.slice(open[0].length);
  const close = /^---[ \t]*(?:\r?\n|$)/m.exec(afterOpen);
  if (!close) return null;
  const header = afterOpen.slice(0, close.index);
  // yaml.dump quotes an id YAML would otherwise read as a number, e.g. '0012'.
  const line = yaml.dump({ id }).trimEnd();
  const eol = open[0].endsWith('\r\n') ? '\r\n' : '\n';
  const newHeader = EMPTY_ID_LINE_RE.test(header)
    ? header.replace(EMPTY_ID_LINE_RE, line)
    : `${header}${line}${eol}`;
  const next = `${open[0]}${newHeader}${afterOpen.slice(close.index)}`;
  try {
    const before = parseMatter(raw, MATTER_OPTS);
    const after = parseMatter(next, MATTER_OPTS);
    const beforeData: Record<string, unknown> = { ...before.data };
    const afterData: Record<string, unknown> = { ...after.data };
    delete beforeData.id;
    delete afterData.id;
    if (String(after.data.id) !== id || after.content !== before.content) return null;
    if (JSON.stringify(afterData) !== JSON.stringify(beforeData)) return null;
  } catch {
    return null;
  }
  return next;
}

/**
 * Furthest from the epoch a date may be, in seconds (about 30 million Golarion
 * years; fewer in a custom calendar with longer days or years). The calendar
 * walks years one by one before the epoch, so a hand-edited value like -1e300
 * would hang the campaign open.
 */
const MAX_ABS_EPOCH_SECONDS = 1e15;

/** The event's date in epoch seconds, or `null` when the front matter holds no usable number. */
function epochSecondsOf(data: Record<string, unknown>): number | null {
  const raw = data.epochSeconds;
  const n =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && raw.trim() !== ''
        ? Number(raw)
        : NaN;
  return Number.isFinite(n) && Math.abs(n) <= MAX_ABS_EPOCH_SECONDS ? n : null;
}

/** The first line of an error message (js-yaml appends a snippet and caret), without a trailing colon. */
function firstLine(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.split('\n')[0].replace(/:$/, '');
}

/**
 * Gives one event file an id if it lacks one, then renames it to its current
 * format name. Two single-step changes at most: an atomic content replace,
 * then a rename that never overwrites. Throws only on an IO error.
 */
function migrateFile(ctx: RunContext, filename: string): FileOutcome {
  const filePath = path.join(ctx.eventsDir, filename);
  const unchanged = (id: string | null, skip?: SkipReason): FileOutcome => ({
    id,
    filename,
    idAdded: false,
    renamed: false,
    ...(skip ? { skip } : {}),
  });

  const raw = fs.readFileSync(filePath, 'utf-8');
  let data: Record<string, unknown>;
  let body: string;
  try {
    ({ data, content: body } = parseMatter(raw, MATTER_OPTS));
  } catch (error) {
    return unchanged(null, { kind: 'unparseable', detail: firstLine(error) });
  }

  const existingId = frontmatterId(data);
  const epochSeconds = epochSecondsOf(data);
  if (epochSeconds === null) return unchanged(existingId, { kind: 'noDate' });
  if (existingId !== null && !isFilenameSafeId(existingId)) {
    return unchanged(existingId, { kind: 'unsafeId', id: existingId });
  }
  // Already in the current format: left alone even if its slug is stale.
  if (existingId !== null && hasIdInEventFilename(filename, existingId)) {
    return unchanged(existingId);
  }

  let id = existingId;
  let idAdded = false;
  if (id === null) {
    const newId = idForFile(filename, ctx.knownIds);
    const withId = withIdLine(raw, newId);
    if (withId === null) return unchanged(null, { kind: 'idNotAdded' });
    writeFileAtomic(filePath, withId);
    ctx.knownIds.add(newId);
    logAction(ctx.campaignPath, {
      addId: { path: `${EVENTS_SUBDIR}/${filename}`, id: newId },
    });
    id = newId;
    idAdded = true;
  }

  const target = buildEventFilename(ctx.cal, {
    date: ctx.cal.fromEpochSeconds(epochSeconds),
    id,
    title: extractH1(body.trimStart()) ?? String(data.title ?? ''),
  });
  if (target === filename) return { id, filename, idAdded, renamed: false };
  let moved: boolean;
  try {
    moved = renameWithoutOverwrite(filePath, path.join(ctx.eventsDir, target));
  } catch (error) {
    return {
      id,
      filename,
      idAdded,
      renamed: false,
      skip: { kind: 'ioError', detail: firstLine(error) },
    };
  }
  if (!moved) {
    return { id, filename, idAdded, renamed: false, skip: { kind: 'targetExists', target } };
  }
  logAction(ctx.campaignPath, {
    renameFile: { oldPath: `${EVENTS_SUBDIR}/${filename}`, newPath: `${EVENTS_SUBDIR}/${target}` },
  });
  return { id, filename: target, idAdded, renamed: true };
}

function skipLine({ filename, reason }: Skipped): string {
  switch (reason.kind) {
    case 'unparseable':
      return t('main:migrations.eventIdInFilenames.skipped.unparseable', {
        filename,
        detail: reason.detail,
      });
    case 'noDate':
      return t('main:migrations.eventIdInFilenames.skipped.noDate', { filename });
    case 'unsafeId':
      return t('main:migrations.eventIdInFilenames.skipped.unsafeId', { filename, id: reason.id });
    case 'idNotAdded':
      return t('main:migrations.eventIdInFilenames.skipped.idNotAdded', { filename });
    case 'targetExists':
      return t('main:migrations.eventIdInFilenames.skipped.targetExists', {
        filename,
        target: reason.target,
      });
    case 'ioError':
      return t('main:migrations.eventIdInFilenames.skipped.ioError', {
        filename,
        detail: reason.detail,
      });
  }
}

/**
 * Renames every event file to `<date>[T<time>]-<id>-<title-slug>.md`
 * (`src/shared/event-filename.ts`), giving an event without an id one first.
 * Never overwrites a file. Files it cannot read, date or name, and files a
 * file-system error stops (a lock, a read-only drive), keep their old name —
 * at most with an id added — and are listed in the summary instead of
 * stopping the campaign from opening. The migration does not run again for
 * them; a listed file that has an id, a date and a usable name gets the new
 * name the next time it is saved in the editor.
 */
export const eventIdInFilenamesMigration: Migration = {
  get name() {
    return t('main:migrations.eventIdInFilenames.name');
  },
  targetVersion: 4,
  run: (campaignPath, onProgress) => {
    const eventsDir = path.join(campaignPath, EVENTS_SUBDIR);
    const filenames = fs.existsSync(eventsDir)
      ? fs
          .readdirSync(eventsDir)
          .filter((f) => SAFE_EVENT_FILENAME_RE.test(f))
          .sort()
      : [];
    if (filenames.length === 0) return t('main:migrations.noChanges');

    const ctx: RunContext = {
      campaignPath,
      eventsDir,
      cal: campaignCalendar(campaignPath),
      knownIds: collectKnownIds(campaignPath),
    };
    const skipped: Skipped[] = [];
    const filesById = new Map<string, string[]>();
    let renamed = 0;
    let idsAdded = 0;

    filenames.forEach((filename, i) => {
      let outcome: FileOutcome;
      try {
        outcome = migrateFile(ctx, filename);
      } catch (error) {
        const skip: SkipReason = { kind: 'ioError', detail: firstLine(error) };
        outcome = { id: null, filename, idAdded: false, renamed: false, skip };
      }
      if (outcome.renamed) renamed++;
      if (outcome.idAdded) idsAdded++;
      if (outcome.skip) skipped.push({ filename, reason: outcome.skip });
      if (outcome.id !== null) {
        filesById.set(outcome.id, [...(filesById.get(outcome.id) ?? []), outcome.filename]);
      }
      onProgress(i + 1, filenames.length);
    });

    const parts: string[] = [];
    if (renamed > 0) {
      parts.push(t('main:migrations.eventIdInFilenames.renamed', { count: renamed }));
    }
    if (idsAdded > 0) {
      parts.push(t('main:migrations.eventIdInFilenames.idsAdded', { count: idsAdded }));
    }
    if (skipped.length > 0) {
      parts.push(
        summarizeList(
          t('main:migrations.eventIdInFilenames.skippedHeading', { count: skipped.length }),
          skipped.map(skipLine),
        ),
      );
    }
    const shared = [...filesById.entries()].filter(([, files]) => files.length > 1);
    if (shared.length > 0) {
      parts.push(
        summarizeList(
          t('main:migrations.eventIdInFilenames.sharedIdsHeading', { count: shared.length }),
          shared.map(([id, files]) =>
            t('main:migrations.eventIdInFilenames.sharedId', { id, files: files.join(', ') }),
          ),
        ),
      );
    }
    return parts.length > 0 ? parts.join('\n') : t('main:migrations.noChanges');
  },
};
