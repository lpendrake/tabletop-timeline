// @vitest-environment happy-dom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { Cards } from '../cards.tsx';
import { CalendarProvider } from '../../calendar/provider';
import type { EventListItem } from '../../data/types';
import type { WeekdayColors } from '../../../theme';

const WEEKDAYS: WeekdayColors = ['#111', '#222', '#333', '#444', '#555', '#666', '#777'];
const EVENT_DATE = '4726-05-04T12:00:00';
const EVENT: EventListItem = {
  filename: 'ambush.md',
  title: 'Ambush',
  date: EVENT_DATE,
  tags: [],
  mtime: '2026-01-01T00:00:00Z',
};

let container: HTMLDivElement;
let root: Root;
let reported: unknown[];
const onError = (e: ErrorEvent) => {
  reported.push(e.error);
  e.preventDefault();
};

beforeEach(() => {
  CalendarProvider._reset();
  reported = [];
  window.addEventListener('error', onError);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  window.removeEventListener('error', onError);
});

function eventSeconds(): number {
  const cal = CalendarProvider.get();
  const date = cal.tryParse(EVENT_DATE);
  if (!date) throw new Error(`Cannot parse ${EVENT_DATE}`);
  return cal.toEpochSeconds(date);
}

/** Renders one card the way the timeline does in session mode: with no click, edit or delete handlers. */
function renderSessionModeCards() {
  const seconds = eventSeconds();
  act(() => {
    root.render(
      <Cards
        events={[EVENT]}
        view={{ centerSeconds: seconds, secondsPerPixel: 432 }}
        size={{ width: 1200, height: 600 }}
        weekdays={WEEKDAYS}
        inGameNowSeconds={seconds}
        expansion={null}
        previewSize={{ width: 400, expandedHeight: 200 }}
        onPreviewSizeChange={() => {}}
      />,
    );
  });
}

describe('Cards in session mode', () => {
  // In session mode the cards still receive clicks (their inline pointer-events
  // wins over the session-mode stylesheet), so a click must be a safe no-op.
  it('clicking a card does nothing and raises no error', () => {
    renderSessionModeCards();
    const card = container.querySelector<HTMLElement>('[data-testid="event-card"]');
    expect(card).not.toBeNull();

    act(() => card!.click());

    expect(reported).toEqual([]);
  });

  it.each(['edit', 'delete'])('the %s button does nothing and raises no error', (action) => {
    renderSessionModeCards();
    const button = container.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
    expect(button).not.toBeNull();

    act(() => button!.click());

    expect(reported).toEqual([]);
  });
});
