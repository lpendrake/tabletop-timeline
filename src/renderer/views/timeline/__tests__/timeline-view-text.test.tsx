// @vitest-environment happy-dom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { installPseudoLocale } from '../../../../shared/i18n/__tests__/pseudo-locale';
import { i18n } from '../../../i18n';
import { untranslatedText } from '../../../i18n/__tests__/untranslated-text';
import { CalendarProvider } from '../../../timeline/calendar/provider';
import { ConfirmDialogProvider } from '../../../shared/confirm-dialog/confirm-provider';
import { TimelineView } from '../timeline-view';

const NOW_ISO = '4726-05-04T15:00:00';

const mocks = vi.hoisted(() => ({
  events: [] as unknown[],
  sessions: [] as unknown[],
  nowSeconds: 0,
}));

vi.mock('../../../timeline/data/ports', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../timeline/data/ports')>();
  return {
    ...actual,
    timelinePort: {
      getState: () => Promise.resolve({ in_game_now_seconds: mocks.nowSeconds }),
      listEvents: () => Promise.resolve(mocks.events),
      getSessions: () => Promise.resolve(mocks.sessions),
      getTags: () => Promise.resolve({}),
      putState: () => Promise.resolve(),
      putSessions: () => Promise.resolve(),
      getEvent: () => Promise.resolve({ event: {}, lastModified: '' }),
    },
    calendarPort: {
      listCustomCalendars: () => Promise.resolve([]),
      getCampaignCalendarId: () => Promise.resolve(null),
    },
  };
});

// Fixture data (event title, session id), the session pill's `sesh:` label (written to event files, so
// English), the weekday abbreviations and month names of the calendar (game data; the weekday is a coloured
// span inside a translated tick label), and the session editor's exit chip (translated with that editor).
const ALLOW = [
  'Ambush',
  's1',
  'Jan 15', // the session pill shows the `sesh:` tag text, which is written to disk and stays English
  /^(Moo|Toi|Wea|Oat|Fir|Sta|Sun)$/,
  /^(Abadius|Calistril|Pharast|Gozran|Desnus|Sarenith|Erastus|Arodus|Rova|Lamashan|Neth|Kuthona)$/,
  // Owned by timeline/session-editor/session-mode.ts, to be translated by a later task: remove this entry then.
  '⎋ esc to exit session management',
];
const SKIP = ['.cm-content'];

let container: HTMLDivElement;
let root: Root;
let restore: (() => Promise<void>) | undefined;

const original = {
  ResizeObserver: globalThis.ResizeObserver,
  getBoundingClientRect: Element.prototype.getBoundingClientRect,
};

beforeEach(() => {
  CalendarProvider._reset();
  const cal = CalendarProvider.get();
  mocks.nowSeconds = cal.toEpochSeconds(cal.tryParse(NOW_ISO)!);
  mocks.events = [
    {
      filename: 'ambush.md',
      title: 'Ambush',
      date: NOW_ISO,
      epochSeconds: mocks.nowSeconds - 3600,
      tags: [],
      mtime: '2026-01-01T00:00:00Z',
    },
  ];
  mocks.sessions = [
    {
      id: 's1',
      inGameStartSeconds: mocks.nowSeconds - 86400,
      inGameEndSeconds: mocks.nowSeconds + 86400,
      realStart: '2024-01-15T19:00:00',
      realEnd: '2024-01-15T23:00:00',
      color: '#6b7c5a',
    },
  ];

  globalThis.ResizeObserver = class {
    constructor(private cb: ResizeObserverCallback) {}
    observe() {
      this.cb(
        [{ contentRect: { width: 1200, height: 600 } } as ResizeObserverEntry],
        this as unknown as ResizeObserver,
      );
    }
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.getBoundingClientRect = function () {
    return {
      left: 0,
      top: 0,
      right: 1200,
      bottom: 600,
      width: 1200,
      height: 600,
      x: 0,
      y: 0,
    } as DOMRect;
  };

  for (const slot of ['far-left', 'left', 'center', 'right', 'settings']) {
    const el = document.createElement('div');
    el.id = `footer-slot-${slot}`;
    document.body.appendChild(el);
  }
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  globalThis.ResizeObserver = original.ResizeObserver;
  Element.prototype.getBoundingClientRect = original.getBoundingClientRect;
  await restore?.();
  restore = undefined;
  await i18n.changeLanguage('en');
});

async function mountView({ pseudo }: { pseudo: boolean }) {
  if (pseudo) restore = await installPseudoLocale();
  await act(async () => {
    root.render(
      <ConfirmDialogProvider>
        <TimelineView
          campaignPath="/campaign"
          pendingJumpFilename={null}
          onJumpHandled={() => {}}
          entityLabelMap={new Map()}
          entityTagLabelMap={new Map()}
        />
      </ConfirmDialogProvider>,
    );
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

function rightClick(target: Element, clientX: number, clientY: number) {
  act(() => {
    target.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY }),
    );
  });
}

function closeMenu() {
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
}

function viewport(): Element {
  return document.querySelector('[data-testid="timeline-viewport"]')!;
}

function openSubmenu(label: string) {
  const row = [...document.querySelectorAll('[role="menuitem"]')].find((el) =>
    el.textContent?.includes(label),
  )!;
  act(() => {
    row.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
  });
}

describe('timeline view text', () => {
  it('Every visible string in the timeline view, canvas context menus and Advance Time popover is translated', async () => {
    await mountView({ pseudo: true });
    // Cards, axis, now marker, session pills and footer buttons are on screen.
    expect(document.querySelector('.event-card')).not.toBeNull();
    expect(document.querySelector('.now-marker')).not.toBeNull();
    expect(document.querySelector('.session-pill')).not.toBeNull();
    expect(document.querySelector('.footer-button, [data-footer-button], button')).not.toBeNull();
    expect(untranslatedText(document.body, { allow: ALLOW, skip: SKIP })).toEqual([]);

    // Canvas context menu on the background, with its in-game time header.
    rightClick(viewport(), 100, 100);
    expect(document.body.textContent).toContain('⟦Create event⟧');
    expect(untranslatedText(document.body, { allow: ALLOW, skip: SKIP })).toEqual([]);

    // Canvas context menu on a session pill, with the "Extend by" submenu open.
    closeMenu();
    const pill = document.querySelector('.session-pill') as HTMLElement;
    const left = parseFloat(pill.style.left) + 5;
    const top = parseFloat(pill.style.top) + 5;
    rightClick(viewport(), left, top);
    openSubmenu('Extend by');
    expect(document.body.textContent).toContain('⟦Half a day⟧');
    expect(untranslatedText(document.body, { allow: ALLOW, skip: SKIP })).toEqual([]);

    // Advance Time popover from the now marker.
    closeMenu();
    rightClick(document.querySelector('.now-marker-labels')!, 600, 500);
    expect(document.querySelector('.advance-time-popover')).not.toBeNull();
    expect(untranslatedText(document.body, { allow: ALLOW, skip: SKIP })).toEqual([]);

    // Event card context menu.
    rightClick(document.querySelector('.event-card')!, 600, 300);
    expect(document.body.textContent).toContain('⟦Open in file explorer⟧');
    expect(untranslatedText(document.body, { allow: ALLOW, skip: SKIP })).toEqual([]);
  });

  it('Duration presets use plural rules', async () => {
    await mountView({ pseudo: false });
    const pill = document.querySelector('.session-pill') as HTMLElement;
    rightClick(viewport(), parseFloat(pill.style.left) + 5, parseFloat(pill.style.top) + 5);
    openSubmenu('Extend by');
    const items = [...document.querySelectorAll('[role="menuitem"]')].map((el) => el.textContent);
    expect(items).toEqual(
      expect.arrayContaining(['1 hour', 'Half a day', '1 day', '1 week', '1 month']),
    );
    expect(i18n.t('timeline:duration.hour', { count: 1 })).toBe('1 hour');
    expect(i18n.t('timeline:duration.hour', { count: 2 })).toBe('2 hours');
    expect(i18n.t('timeline:duration.week', { count: 2 })).toBe('2 weeks');
    expect(i18n.t('timeline:advanceTime.plusDays', { count: 1 })).toBe('+1 day');
    expect(i18n.t('timeline:advanceTime.plusDays', { count: 3 })).toBe('+3 days');
  });
});
