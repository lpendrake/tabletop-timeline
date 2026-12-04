// @vitest-environment happy-dom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { fireEvent } from '@testing-library/react';
import { ContextMenu, type ContextMenuProps } from '../context-menu';
import type { ContextMenuItem } from '../types';

let container: HTMLDivElement;
let root: Root;

const LINE_RECT = { top: 100, left: 50, right: 150, bottom: 120, width: 100, height: 20 };

function setup() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  Object.defineProperty(window, 'innerWidth', { value: 800, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 600, configurable: true });
  HTMLElement.prototype.getBoundingClientRect = vi.fn(() => ({
    width: 200,
    height: 100,
    top: 0,
    left: 0,
    right: 200,
    bottom: 100,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  })) as unknown as typeof HTMLElement.prototype.getBoundingClientRect;
}

function teardown() {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
}

function items(): ContextMenuItem[] {
  return [
    { kind: 'action', label: 'Alpha', onSelect: vi.fn() },
    { kind: 'action', label: 'Beta', onSelect: vi.fn() },
    { kind: 'action', label: 'Gamma', onSelect: vi.fn() },
    { kind: 'action', label: 'Delta', onSelect: vi.fn() },
  ];
}

function renderMenu(props: Partial<ContextMenuProps> = {}) {
  const onClose = props.onClose ?? vi.fn();
  act(() => {
    root.render(
      <ContextMenu
        items={props.items ?? items()}
        x={10}
        y={10}
        onClose={onClose}
        anchor={{ lineRect: LINE_RECT, prefer: 'below' }}
        {...props}
      />,
    );
  });
  return onClose;
}

function panel(): HTMLElement {
  return container.querySelector('.context-menu') as HTMLElement;
}

function searchInput(): HTMLInputElement | null {
  return container.querySelector('.context-menu-search-input');
}

function labels(): string[] {
  return [...container.querySelectorAll('.context-menu-item')].map((e) => e.textContent ?? '');
}

function highlightedLabel(): string | undefined {
  return container.querySelector('.context-menu-item--highlighted')?.textContent ?? undefined;
}

function pressKey(key: string) {
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });
}

function type(value: string) {
  act(() => {
    fireEvent.change(searchInput()!, { target: { value } });
  });
}

describe('ContextMenu — searchOnOpen, searchPrefix and maxVisibleRows', () => {
  beforeEach(setup);
  afterEach(teardown);

  it('with searchOnOpen the search box is shown and focused as soon as the menu opens', () => {
    // Record whether the panel was still hidden when the input took focus.
    const hiddenAtFocus: boolean[] = [];
    const realFocus = HTMLElement.prototype.focus;
    vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (
      this: HTMLElement,
      options?: FocusOptions,
    ) {
      if (this.classList.contains('context-menu-search-input')) {
        hiddenAtFocus.push(panel().style.visibility === 'hidden');
      }
      realFocus.call(this, options);
    });

    renderMenu({ searchOnOpen: true });

    expect(searchInput()).not.toBeNull();
    expect(document.activeElement).toBe(searchInput());
    expect(hiddenAtFocus).toEqual([false]);
    expect(labels()).toEqual(['Alpha', 'Beta', 'Gamma', 'Delta']);
    expect(highlightedLabel()).toBe('Alpha');
    expect(container.querySelector('.context-menu-search-echo--empty')).toBeNull();
    expect(container.querySelector('.context-menu-search-echo')?.textContent).toBe('Alpha');
  });

  it('with searchOnOpen clearing the query keeps the search box and lists everything again', () => {
    renderMenu({ searchOnOpen: true });

    type('be');
    expect(labels()).toEqual(['Beta']);

    type('');
    expect(searchInput()).not.toBeNull();
    expect(labels()).toEqual(['Alpha', 'Beta', 'Gamma', 'Delta']);
    expect(highlightedLabel()).toBe('Alpha');
  });

  it("with searchOnOpen Backspace on an empty search closes with reason 'backspace'", () => {
    const onClose = renderMenu({ searchOnOpen: true, backspaceCloses: true });

    type('a');
    pressKey('Backspace');
    expect(onClose).not.toHaveBeenCalled();

    type('');
    pressKey('Backspace');
    expect(onClose).toHaveBeenCalledWith('backspace', '');
  });

  it("with searchOnOpen a space on an empty search closes with reason 'space'", () => {
    const onClose = renderMenu({ searchOnOpen: true, spaceCloses: true });

    type('a');
    pressKey(' ');
    expect(onClose).not.toHaveBeenCalled();

    type('');
    pressKey(' ');
    expect(onClose).toHaveBeenCalledWith('space', '');
  });

  it('the search prefix is shown before the search box', () => {
    renderMenu({ searchOnOpen: true, searchPrefix: '@' });

    const prefix = container.querySelector('.context-menu-search-prefix');
    expect(prefix?.textContent).toBe('@');
    expect(prefix?.nextElementSibling).toBe(searchInput());
  });

  it('maxVisibleRows limits the list to that many rows and scrolls the rest', () => {
    renderMenu({ searchOnOpen: true, maxVisibleRows: 3 });

    const list = container.querySelector('.context-menu-list') as HTMLElement;
    expect(list.style.maxHeight).toBe('calc(var(--context-menu-row-height) * 3)');
    expect(list.querySelectorAll('.context-menu-item')).toHaveLength(4);
    // The search row sits outside the capped, scrolling list so it stays pinned.
    expect(list.contains(container.querySelector('.context-menu-search-row'))).toBe(false);
    expect(panel().contains(list)).toBe(true);
  });

  it('arrowing past the visible rows scrolls the highlighted row into view', () => {
    const scrollIntoView = vi
      .spyOn(Element.prototype, 'scrollIntoView')
      .mockImplementation(() => {});
    renderMenu({ searchOnOpen: true, maxVisibleRows: 2 });
    scrollIntoView.mockClear();

    pressKey('ArrowDown');
    pressKey('ArrowDown');
    pressKey('ArrowDown');

    expect(highlightedLabel()).toBe('Delta');
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'nearest' });
    const lastRow = scrollIntoView.mock.contexts.at(-1) as HTMLElement;
    expect(lastRow.textContent).toBe('Delta');
  });

  it('with maxVisibleRows, arrowing outside search scrolls the highlighted row into view', () => {
    const scrollIntoView = vi
      .spyOn(Element.prototype, 'scrollIntoView')
      .mockImplementation(() => {});
    renderMenu({ maxVisibleRows: 2 });
    expect(searchInput()).toBeNull();
    scrollIntoView.mockClear();

    pressKey('ArrowDown');
    pressKey('ArrowDown');
    pressKey('ArrowDown');

    expect(highlightedLabel()).toBe('Delta');
    expect(scrollIntoView).toHaveBeenCalledTimes(3);
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'nearest' });
    const lastRow = scrollIntoView.mock.contexts.at(-1) as HTMLElement;
    expect(lastRow.textContent).toBe('Delta');
  });

  it('with searchOnOpen Escape closes the menu instead of leaving search', () => {
    const onClose = renderMenu({ searchOnOpen: true });

    type('a');
    pressKey('Escape');

    expect(onClose).toHaveBeenCalledWith('escape', 'a');
  });

  it('menus without these options still show no search box until the first keystroke', () => {
    renderMenu({ anchor: undefined });

    expect(searchInput()).toBeNull();
    expect(container.querySelector('.context-menu-list')).toBeNull();
    expect(container.querySelector('.context-menu-search-prefix')).toBeNull();
    expect(labels()).toEqual(['Alpha', 'Beta', 'Gamma', 'Delta']);

    pressKey('b');
    expect(searchInput()).not.toBeNull();
    expect(searchInput()!.classList.contains('context-menu-search-input--always-active')).toBe(
      false,
    );
  });
});
