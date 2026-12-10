import { CalendarProvider } from '../calendar/provider';
import type { Session } from '../data/types';
import { sessionBoundarySeconds } from '../render/session-bands';
import { ThemeProvider } from '../../theme';
import { t } from '../../../shared/i18n';

export const COLOR_STORAGE_KEY = 'tabletop-timeline:session-color-idx';

export interface SessionBuffer {
  id: string;
  inGameStart: string;
  inGameEnd: string;
  realStart: string;
  realEnd: string;
  color: string;
  notes: string;
}

export type SessionEditorMode =
  | { kind: 'create'; prefill?: { inGameStart: string; inGameEnd: string } }
  | { kind: 'edit'; sessionId: string };

export function nextDefaultColor(): string {
  const colors = ThemeProvider.get().timeline.sessions;
  const stored = localStorage.getItem(COLOR_STORAGE_KEY);
  const last = stored !== null ? parseInt(stored, 10) : -1;
  return colors[(last + 1) % colors.length];
}

export function recordColorUsed(color: string): void {
  const colors = ThemeProvider.get().timeline.sessions;
  const idx = colors.indexOf(color);
  if (idx >= 0) localStorage.setItem(COLOR_STORAGE_KEY, String(idx));
}

export function randomSessionId(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  for (let i = 0; i < 4; i++) id += chars[Math.floor(Math.random() * chars.length)];
  return id;
}

export function toDatetimeLocal(isoRealWorld: string): string {
  return isoRealWorld.slice(0, 16);
}

export function fromDatetimeLocal(val: string): string {
  return val.length === 16 ? val + ':00' : val;
}

export function validateSessionBuffer(
  buf: SessionBuffer,
  existingSessions: Session[],
  isNew: boolean,
): string | null {
  const cal = CalendarProvider.get();
  if (!buf.inGameStart || !cal.tryParse(buf.inGameStart)) {
    return t('events:sessionEditor.invalidStart');
  }
  if (!buf.inGameEnd || !cal.tryParse(buf.inGameEnd)) {
    return t('events:sessionEditor.invalidEnd');
  }
  const realDay = buf.realStart.slice(0, 10);
  const editingId = isNew ? null : buf.id;
  const sameDaySessions = existingSessions.filter(
    (s) => s.id !== editingId && s.realStart.slice(0, 10) === realDay,
  );
  if (sameDaySessions.length > 0) {
    const startParsed = cal.tryParse(buf.inGameStart);
    const endParsed = cal.tryParse(buf.inGameEnd);
    if (startParsed && endParsed) {
      const newStart = cal.toEpochSeconds(startParsed);
      const newEnd = cal.toEpochSeconds(endParsed);
      for (const s of sameDaySessions) {
        const existStart = sessionBoundarySeconds(s.inGameStartSeconds, s.inGameStart);
        const existEnd = sessionBoundarySeconds(s.inGameEndSeconds, s.inGameEnd);
        if (existStart === existEnd) continue;
        const overlaps = newStart < existEnd && existStart < newEnd;
        if (overlaps) {
          return t('events:sessionEditor.overlap');
        }
      }
    }
  }
  return null;
}

export function bufferFromSession(s: Session): SessionBuffer {
  const cal = CalendarProvider.get();
  // Reconstruct the in-game date strings from seconds when the legacy string fields are absent.
  const inGameStart =
    s.inGameStart ??
    (s.inGameStartSeconds != null ? cal.format(cal.fromEpochSeconds(s.inGameStartSeconds)) : '');
  const inGameEnd =
    s.inGameEnd ??
    (s.inGameEndSeconds != null ? cal.format(cal.fromEpochSeconds(s.inGameEndSeconds)) : '');
  return {
    id: s.id,
    inGameStart,
    inGameEnd,
    realStart: s.realStart,
    realEnd: s.realEnd,
    color: s.color,
    notes: s.notes ?? '',
  };
}

export function emptyBuffer(prefill?: { inGameStart: string; inGameEnd: string }): SessionBuffer {
  const today = new Date().toISOString().slice(0, 10);
  return {
    id: '',
    inGameStart: prefill?.inGameStart ?? '',
    inGameEnd: prefill?.inGameEnd ?? '',
    realStart: `${today}T12:00:00`,
    realEnd: `${today}T16:00:00`,
    color: nextDefaultColor(),
    notes: '',
  };
}

export function buildSavedSession(
  buf: SessionBuffer,
  existingSessions: Session[],
  isNew: boolean,
): Session {
  const cal = CalendarProvider.get();
  let id = buf.id;
  if (isNew) {
    do {
      id = randomSessionId();
    } while (existingSessions.some((s) => s.id === id));
  }
  const session: Session = {
    id,
    realStart: buf.realStart,
    realEnd: buf.realEnd,
    color: buf.color,
    notes: buf.notes,
  };
  const startParsed = cal.tryParse(buf.inGameStart);
  if (startParsed) session.inGameStartSeconds = cal.toEpochSeconds(startParsed);
  const endParsed = cal.tryParse(buf.inGameEnd);
  if (endParsed) session.inGameEndSeconds = cal.toEpochSeconds(endParsed);
  return session;
}
