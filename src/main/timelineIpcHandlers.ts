import { ipcMain, shell } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { parseMatter, stringifyMatter } from '../shared/matter.js';
import { generateShortId } from '../shared/ids.js';
import { extractH1, frontmatterId } from '../shared/frontmatter.js';
import { t } from '../shared/i18n/index.js';
import { MATTER_OPTS } from './matter-opts.js';
import { renameWithoutOverwrite } from './safe-file-ops.js';
import { SAFE_EVENT_FILENAME_RE } from '../shared/event-filename.js';

import type {
  CreateEventResult,
  Event,
  EventFrontmatter,
  EventListItem,
  EventWithMtime,
  Session,
  State,
  TagsRegistry,
  ConflictResult,
} from '../renderer/timeline/data/types.js';

function assertSafeFilename(dir: string, filename: string): void {
  if (!SAFE_EVENT_FILENAME_RE.test(filename)) {
    throw new Error(`Unsafe event filename: ${filename}`);
  }
  // Belt-and-suspenders: ensure the resolved path stays inside dir
  const resolved = path.resolve(path.join(dir, filename));
  if (!resolved.startsWith(path.resolve(dir) + path.sep)) {
    throw new Error(`Path traversal detected for filename: ${filename}`);
  }
}

function eventsDir(campaignPath: string) {
  return path.join(campaignPath, 'timeline');
}

function fileMtime(filePath: string): string {
  // NOTE: mtime precision varies by filesystem (ext4: ms, FAT: 2s, APFS: ns).
  // Two saves within the same tick may produce the same mtime string, allowing a
  // silent clobber. For a single-user desktop app this is acceptable; a future
  // strengthening is to use a content hash (sha1) as the ETag instead.
  return fs.statSync(filePath).mtime.toISOString();
}

export function parseEventFile(
  filePath: string,
  filename: string,
): { event: Event; lastModified: string } {
  const raw = fs.readFileSync(filePath, 'utf-8');
  const { data, content: body } = parseMatter(raw, MATTER_OPTS);
  const lastModified = fileMtime(filePath);
  const h1 = extractH1(body.trimStart());
  const event: Event = {
    filename,
    title: h1 ?? String(data.title ?? ''),
    ...(data.date !== undefined ? { date: String(data.date) } : {}),
    ...(data.epochSeconds !== undefined ? { epochSeconds: Number(data.epochSeconds) } : {}),
    tags: Array.isArray(data.tags) ? data.tags : [],
    ...(data.color !== undefined ? { color: String(data.color) } : {}),
    ...(data.status !== undefined ? { status: data.status as Event['status'] } : {}),
    ...(frontmatterId(data) !== null ? { id: frontmatterId(data) as string } : {}),
    ...(data.tagLabelOverride !== undefined
      ? { tagLabelOverride: String(data.tagLabelOverride) }
      : {}),
    ...(data.linkLabelOverride !== undefined
      ? { linkLabelOverride: String(data.linkLabelOverride) }
      : {}),
    body: body.trimStart(),
    mtime: lastModified,
  };
  return { event, lastModified };
}

/** The name of the event file in `dir` whose front matter holds `id`, or `null`. */
function findEventFileById(dir: string, id: string): string | null {
  for (const name of fs.readdirSync(dir).filter((f) => SAFE_EVENT_FILENAME_RE.test(f))) {
    try {
      const raw = fs.readFileSync(path.join(dir, name), 'utf-8');
      if (frontmatterId(parseMatter(raw, MATTER_OPTS).data) === id) return name;
    } catch {
      // An unreadable file is not the one being looked for.
    }
  }
  return null;
}

export function updateEventHandler(
  campaignPath: string,
  requestedFilename: string,
  frontmatter: EventFrontmatter,
  body: string,
  ifUnmodifiedSince: string,
  desiredFilename?: string,
): EventWithMtime | ConflictResult {
  const dir = eventsDir(campaignPath);
  assertSafeFilename(dir, requestedFilename);
  // The file may have been renamed since the editor opened it (by the file-name
  // migration, a sync client or another save): follow the event's id to it.
  let filename = requestedFilename;
  if (!fs.existsSync(path.join(dir, filename))) {
    const found = frontmatter.id ? findEventFileById(dir, frontmatter.id) : null;
    if (!found) throw new Error(t('main:events.fileMissing', { filename }));
    filename = found;
  }
  const filePath = path.join(dir, filename);
  const currentMtime = fileMtime(filePath);
  if (currentMtime !== ifUnmodifiedSince) return { conflict: true };

  // Preserve frontmatter fields the editor doesn't manage.
  const editorFields = new Set([
    'title',
    'date',
    'epochSeconds',
    'tags',
    'color',
    'id',
    'tagLabelOverride',
    'linkLabelOverride',
  ]);
  const existing = parseMatter(fs.readFileSync(filePath, 'utf-8'), MATTER_OPTS).data;
  const preserved: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(existing)) {
    if (!editorFields.has(key)) preserved[key] = value;
  }
  const merged: Record<string, unknown> = {
    ...preserved,
    ...(frontmatter as unknown as Record<string, unknown>),
  };
  // An id never changes once set: the one on disk wins over whatever the editor sent.
  const diskId = frontmatterId(existing);
  if (diskId !== null) merged.id = existing.id;
  fs.writeFileSync(filePath, stringifyMatter(body, merged, MATTER_OPTS), 'utf-8');

  // Optional rename to the desired name, which carries the event's id. It is
  // skipped when the editor built it for an id other than the one on disk, and
  // when another file already holds the name (two files sharing an id): the
  // event then keeps its current name rather than overwrite that file.
  const nameIsForThisEvent = diskId === null || !frontmatter.id || frontmatter.id === diskId;
  if (desiredFilename && desiredFilename !== filename && nameIsForThisEvent) {
    assertSafeFilename(dir, desiredFilename);
    const newFilePath = path.join(dir, desiredFilename);
    if (renameWithoutOverwrite(filePath, newFilePath)) {
      return parseEventFile(newFilePath, desiredFilename);
    }
    console.warn(`Not renaming ${filename}: ${desiredFilename} already exists.`);
  }

  return parseEventFile(filePath, filename);
}

export function createEventHandler(
  campaignPath: string,
  filename: string,
  frontmatter: EventFrontmatter,
  body: string,
): CreateEventResult {
  const dir = eventsDir(campaignPath);
  assertSafeFilename(dir, filename);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, filename);
  const fmWithId: EventFrontmatter = frontmatter.id
    ? frontmatter
    : { ...frontmatter, id: generateShortId() };
  const content = stringifyMatter(
    body,
    fmWithId as unknown as Record<string, unknown>,
    MATTER_OPTS,
  );
  // 'wx' flag: fail if the file already exists, preventing silent clobbers.
  try {
    fs.writeFileSync(filePath, content, { encoding: 'utf-8', flag: 'wx' });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') {
      return { ok: false, reason: 'duplicate' };
    }
    throw err;
  }
  return { ok: true, event: parseEventFile(filePath, filename) };
}

/** The listing entry for one event file, or `null` (logged) when it cannot be read or parsed. */
function readEventListItem(dir: string, filename: string): EventListItem | null {
  const filePath = path.join(dir, filename);
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const { data, content: body } = parseMatter(raw, MATTER_OPTS);
    const h1 = extractH1(body.trimStart());
    return {
      filename,
      title: h1 ?? String(data.title ?? ''),
      ...(data.date !== undefined ? { date: String(data.date) } : {}),
      ...(data.epochSeconds !== undefined ? { epochSeconds: Number(data.epochSeconds) } : {}),
      tags: Array.isArray(data.tags) ? data.tags : [],
      ...(frontmatterId(data) !== null ? { id: frontmatterId(data) as string } : {}),
      ...(data.color !== undefined ? { color: String(data.color) } : {}),
      ...(data.status !== undefined ? { status: data.status as EventListItem['status'] } : {}),
      mtime: fileMtime(filePath),
    } satisfies EventListItem;
  } catch (error) {
    // One bad event (front matter that is not readable YAML/JSON) must not stop the timeline loading.
    console.error(`Skipping event ${filename}:`, error);
    return null;
  }
}

export function registerTimelineIpcHandlers() {
  ipcMain.handle('timeline:listEvents', (_event, campaignPath: string): EventListItem[] => {
    const dir = eventsDir(campaignPath);
    if (!fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir)
      .filter((f) => SAFE_EVENT_FILENAME_RE.test(f))
      .map((filename) => readEventListItem(dir, filename))
      .filter((item): item is EventListItem => item !== null);
  });

  ipcMain.handle(
    'timeline:getEvent',
    (_event, campaignPath: string, filename: string): EventWithMtime => {
      const dir = eventsDir(campaignPath);
      assertSafeFilename(dir, filename);
      return parseEventFile(path.join(dir, filename), filename);
    },
  );

  ipcMain.handle(
    'timeline:updateEvent',
    (
      _event,
      campaignPath: string,
      filename: string,
      frontmatter: EventFrontmatter,
      body: string,
      ifUnmodifiedSince: string,
      desiredFilename?: string,
    ) =>
      updateEventHandler(
        campaignPath,
        filename,
        frontmatter,
        body,
        ifUnmodifiedSince,
        desiredFilename,
      ),
  );

  ipcMain.handle(
    'timeline:createEvent',
    (
      _event,
      campaignPath: string,
      filename: string,
      frontmatter: EventFrontmatter,
      body: string,
    ): CreateEventResult => {
      return createEventHandler(campaignPath, filename, frontmatter, body);
    },
  );

  ipcMain.handle(
    'timeline:deleteEvent',
    async (
      _event,
      campaignPath: string,
      filename: string,
      ifUnmodifiedSince: string,
    ): Promise<{ ok: true } | ConflictResult> => {
      const dir = eventsDir(campaignPath);
      assertSafeFilename(dir, filename);
      const filePath = path.join(dir, filename);
      const currentMtime = fileMtime(filePath);
      if (currentMtime !== ifUnmodifiedSince) return { conflict: true };
      await shell.trashItem(path.resolve(filePath));
      return { ok: true };
    },
  );

  // getSessions/getTags return empty-ish defaults when the file doesn't exist
  // yet (the file is optional / auto-created on first write). getState likewise.
  // getEvent, by contrast, throws on missing file — it is an addressable
  // resource and a miss is a caller error.
  ipcMain.handle('timeline:getSessions', (_event, campaignPath: string): Session[] => {
    const filePath = path.join(campaignPath, 'sessions.json');
    if (!fs.existsSync(filePath)) return [];
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Session[];
  });

  ipcMain.handle(
    'timeline:putSessions',
    (_event, campaignPath: string, sessions: Session[]): { ok: true } => {
      const filePath = path.join(campaignPath, 'sessions.json');
      fs.writeFileSync(filePath, JSON.stringify(sessions, null, 2), 'utf-8');
      return { ok: true };
    },
  );

  ipcMain.handle('timeline:getState', (_event, campaignPath: string): State => {
    const filePath = path.join(campaignPath, 'timeline', 'state.json');
    if (!fs.existsSync(filePath)) {
      return { in_game_now: '', campaign_start: '' };
    }
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as State;
  });

  ipcMain.handle(
    'timeline:putState',
    (_event, campaignPath: string, state: State): { ok: true } => {
      const filePath = path.join(campaignPath, 'timeline', 'state.json');
      fs.writeFileSync(filePath, JSON.stringify(state, null, 2), 'utf-8');
      return { ok: true };
    },
  );

  ipcMain.handle('timeline:getTags', (_event, campaignPath: string): TagsRegistry => {
    const filePath = path.join(campaignPath, 'tags.json');
    if (!fs.existsSync(filePath)) return {};
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as TagsRegistry;
  });
}
