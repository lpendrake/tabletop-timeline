// @vitest-environment happy-dom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { FilterChip } from '../filter-chip';
import { FilterPanel } from '../filter-panel';
import type { DateFilter, TagFilter } from '../types';
import type { EventListItem } from '../../data/types';
import { installPseudoLocale } from '../../../../shared/i18n/__tests__/pseudo-locale';
import { untranslatedText } from '../../../i18n/__tests__/untranslated-text';

const TAG_FILTER: TagFilter = {
  id: 'f1',
  type: 'tag',
  enabled: true,
  pinned: true,
  tags: ['plot'],
};
const DATE_FILTER: DateFilter = {
  id: 'f2',
  type: 'date',
  enabled: false,
  pinned: false,
  field: 'in-game',
  from: '4726-01-01',
  to: null,
};
const EVENTS: EventListItem[] = [
  {
    filename: 'a.md',
    title: 'A',
    date: '4726-01-01',
    mtime: '2026-01-01T00:00:00Z',
    tags: ['npc'],
  },
];

let container: HTMLDivElement;
let root: Root;

function mount(element: React.ReactElement) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(element));
}

function chip(filter: TagFilter | DateFilter, isEditing: boolean) {
  return (
    <FilterChip
      filter={filter}
      isEditing={isEditing}
      events={EVENTS}
      sessions={[]}
      inGameNow="4726-05-04"
      onToggle={vi.fn()}
      onPin={vi.fn()}
      onRemove={vi.fn()}
      onEditClick={vi.fn()}
      onUpdate={vi.fn()}
      onDoneEditing={vi.fn()}
    />
  );
}

// Fixture tag names and the ISO format example.
const ALLOW = ['plot', 'npc', 'YYYY-MM-DD'];

describe('Every visible string in the event editor, new-event modal, session editor and filter chips is translated', () => {
  let restore: (() => Promise<void>) | undefined;

  afterEach(async () => {
    await act(async () => {
      await restore?.();
    });
    act(() => root.unmount());
    container.remove();
  });

  it('the filter chips with their tag and date editors', async () => {
    mount(
      <>
        {chip(TAG_FILTER, true)}
        {chip(DATE_FILTER, true)}
      </>,
    );
    await act(async () => {
      restore = await installPseudoLocale();
    });
    expect(untranslatedText(document.body, { allow: ALLOW })).toEqual([]);
  });

  it('the filter panel and its add menu', async () => {
    mount(
      <FilterPanel
        filterState={{ filters: [TAG_FILTER] }}
        events={EVENTS}
        sessions={[]}
        inGameNow="4726-05-04"
        onAdd={vi.fn()}
        onRemove={vi.fn()}
        onToggle={vi.fn()}
        onPin={vi.fn()}
        onUpdate={vi.fn()}
      />,
    );
    await act(async () => {
      restore = await installPseudoLocale();
    });
    act(() => {
      document.querySelector<HTMLButtonElement>('.filter-add-btn')!.click();
    });
    expect(document.querySelector('.filter-add-menu')).not.toBeNull();
    expect(untranslatedText(document.body, { allow: ALLOW })).toEqual([]);
  });
});
