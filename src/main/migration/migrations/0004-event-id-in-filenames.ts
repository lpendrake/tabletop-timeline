import * as fs from 'node:fs';
import * as path from 'node:path';
import yaml from 'js-yaml';
import { t } from '../../../shared/i18n/index.js';
import { parseMatter } from '../../../shared/matter.js';
import { extractH1 } from '../../../shared/frontmatter.js';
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
import { summarizeList } from '../../campaign-loader.js';
import type { Migration } from '../migration.js';
import { appendMigrationLog } from '../migration-log.js';

const LOG_NAME = '0004-event-id-in-filenames';
const EVENTS_SUBDIR = 'timeline';
const NOTES_SUBDIR = 'notes';

/** Why an event file was left as it is. */
type SkipReason =
  | { kind: 'unparseable'; detail: string }
  | { kind: 'noDate' }
  | { kind: 'unsafeId'; id: string }
  | { kind: 'idNotAdded' }
  | { kind: 'targetExists'; target: string };

interface Skipped {
  filename: string;
  reason: SkipReason;
}

/** The calendar the timeline uses for this campaign, resolved the same way the renderer does. */
function campaignCalendar(campaignPath: string): Calendar {
  const id = getCampaignCalendar(campaignPath) ?? GOLARION_ID;
  return createCalendar(resolveCalendar(id, listCustomCalendars(campaignPath)));
}

/** A frontmatter id as the app reads it, or `null` when the file has none. */
function idOf(data: Record<string, unknown>): string | null {
  const raw = data.id;
  if (raw === undefined || raw === null || raw === '') return null;
  return String(raw);
}

/** Every `.md` file under `dir`, recursively, skipping dot entries as the file watcher does. */
function markdownFilesUnder(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const found: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...markdownFilesUnder(full));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) found.push(full);
  }
  return found;
}

/** Ids already used by notes and events, so a generated id is unique across the campaign. */
function collectKnownIds(campaignPath: string): Set<string> {
  const ids = new Set<string>();
  const files = [
    ...markdownFilesUnder(path.join(campaignPath, NOTES_SUBDIR)),
    ...markdownFilesUnder(path.join(campaignPath, EVENTS_SUBDIR)),
  ];
  for (const file of files) {
    try {
      const id = idOf(parseMatter(fs.readFileSync(file, 'utf-8'), MATTER_OPTS).data);
      if (id) ids.add(id);
    } catch {
      // An unreadable file contributes no id; it is reported where it matters (events below).
    }
  }
  return ids;
}

/**
 * `raw` with `id: <id>` added as the last line of its YAML front matter, keeping
 * every other byte (comments, key order, formatting) as it was. Returns `null`
 * when the result would not read back as the same front matter plus the id, e.g.
 * a JSON header or YAML that an appended line would change.
 */
export function withIdLine(raw: string, id: string): string | null {
  // Only a plain `---` opener: `---json` and other header languages are left alone.
  const open = /^---[ \t]*\r?\n/.exec(raw);
  if (!open) return null;
  const close = /^---[ \t]*(?:\r?\n|$)/m.exec(raw.slice(open[0].length));
  if (!close) return null;
  const insertAt = open[0].length + close.index;
  const eol = open[0].endsWith('\r\n') ? '\r\n' : '\n';
  // yaml.dump quotes an id YAML would otherwise read as a number, e.g. '0012'.
  const line = yaml.dump({ id }).trimEnd();
  const next = `${raw.slice(0, insertAt)}${line}${eol}${raw.slice(insertAt)}`;
  try {
    const before = parseMatter(raw, MATTER_OPTS);
    const after = parseMatter(next, MATTER_OPTS);
    const { id: addedId, ...rest } = after.data;
    if (String(addedId) !== id || after.content !== before.content) return null;
    if (JSON.stringify(rest) !== JSON.stringify(before.data)) return null;
  } catch {
    return null;
  }
  return next;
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
  }
}

/** The first line of an error message (js-yaml appends a snippet and caret), without a trailing colon. */
function firstLine(message: string): string {
  return message.split('\n')[0].replace(/:$/, '');
}

/**
 * Renames every event file to `<date>[T<time>]-<id>-<title-slug>.md`
 * (`src/shared/event-filename.ts`), giving an event without an id a new one
 * first. Never overwrites a file; files it cannot read, date or name are left
 * untouched and listed in the summary. Each file goes through at most two
 * single-step changes (add the id, then rename), so a failure partway leaves
 * every file either as it was, renamed, or with only an id added under its old
 * name — and running it again finishes the job.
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

    const cal = campaignCalendar(campaignPath);
    const knownIds = collectKnownIds(campaignPath);
    const skipped: Skipped[] = [];
    const filesById = new Map<string, string[]>();
    let renamed = 0;
    let idsAdded = 0;

    filenames.forEach((filename, i) => {
      const filePath = path.join(eventsDir, filename);
      let raw: string;
      let data: Record<string, unknown>;
      let body: string;
      try {
        raw = fs.readFileSync(filePath, 'utf-8');
        ({ data, content: body } = parseMatter(raw, MATTER_OPTS));
      } catch (error) {
        const detail = firstLine(error instanceof Error ? error.message : String(error));
        skipped.push({ filename, reason: { kind: 'unparseable', detail } });
        onProgress(i + 1, filenames.length);
        return;
      }

      const skip = (reason: SkipReason) => skipped.push({ filename, reason });
      const existingId = idOf(data);
      const epochSeconds = Number(data.epochSeconds);
      let current = filename;

      if (data.epochSeconds === undefined || !Number.isFinite(epochSeconds)) {
        skip({ kind: 'noDate' });
      } else if (existingId !== null && !isFilenameSafeId(existingId)) {
        skip({ kind: 'unsafeId', id: existingId });
      } else if (existingId !== null && hasIdInEventFilename(filename, existingId)) {
        // Already in the current format: left alone even if its slug is stale.
      } else {
        let id = existingId;
        if (id === null) {
          const newId = generateShortId(knownIds);
          const withId = withIdLine(raw, newId);
          if (withId === null) {
            skip({ kind: 'idNotAdded' });
          } else {
            writeFileAtomic(filePath, withId);
            knownIds.add(newId);
            id = newId;
            idsAdded++;
            appendMigrationLog(campaignPath, LOG_NAME, {
              addId: { path: `${EVENTS_SUBDIR}/${filename}`, id: newId },
            });
          }
        }
        if (id !== null) {
          const target = buildEventFilename(cal, {
            dateText: cal.format(cal.fromEpochSeconds(epochSeconds)),
            id,
            title: extractH1(body.trimStart()) ?? String(data.title ?? ''),
          });
          if (target !== filename) {
            if (renameWithoutOverwrite(filePath, path.join(eventsDir, target))) {
              current = target;
              renamed++;
              appendMigrationLog(campaignPath, LOG_NAME, {
                renameFile: {
                  oldPath: `${EVENTS_SUBDIR}/${filename}`,
                  newPath: `${EVENTS_SUBDIR}/${target}`,
                },
              });
            } else {
              skip({ kind: 'targetExists', target });
            }
          }
        }
      }

      if (existingId !== null) {
        filesById.set(existingId, [...(filesById.get(existingId) ?? []), current]);
      }
      onProgress(i + 1, filenames.length);
    });

    const parts: string[] = [];
    if (renamed > 0)
      parts.push(t('main:migrations.eventIdInFilenames.renamed', { count: renamed }));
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
