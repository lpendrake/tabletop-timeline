// @vitest-environment happy-dom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { fireEvent } from '@testing-library/react';
import { installPseudoLocale } from '../../../shared/i18n/__tests__/pseudo-locale';
import { untranslatedText } from '../../i18n/__tests__/untranslated-text';
import { Footer } from '../footer';
import { SearchOverlay } from '../search-overlay';
import { CampaignLoadOverlay } from '../campaign-load-overlay';

let container: HTMLDivElement;
let root: Root;
let restore: (() => Promise<void>) | undefined;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  Object.defineProperty(window, 'fsApi', {
    configurable: true,
    value: {
      timelineListEvents: vi
        .fn()
        .mockResolvedValue([
          { filename: 'dragon.md', mtime: '', title: 'Dragon attack', date: '1 Jan 4700' },
        ]),
      timelineGetEvent: vi.fn().mockResolvedValue({ event: { body: 'A dragon arrives' } }),
      buildIndex: vi
        .fn()
        .mockResolvedValue([
          { id: 'n1', type: 'note', path: 'notes/dragons.md', title: 'Dragons', tags: [] },
        ]),
      read: vi.fn().mockResolvedValue('A dragon note'),
    },
  });
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
    cb();
    return 0;
  });
});

afterEach(async () => {
  act(() => root.unmount());
  container.remove();
  await act(async () => {
    await restore?.();
  });
  restore = undefined;
  vi.unstubAllGlobals();
});

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('App shell translation', () => {
  it('Every visible string in the footer, search overlay and campaign load overlay is translated', async () => {
    await act(async () => {
      restore = await installPseudoLocale();
    });

    // Footer with the view menu open.
    act(() =>
      root.render(
        <Footer
          currentView="timeline"
          onChangeView={() => {}}
          onBackToCampaigns={() => {}}
          onOpenSettings={() => {}}
          settingsOpen={false}
        />,
      ),
    );
    fireEvent.click(container.querySelector('div[style*="cursor: pointer"]')!);
    expect(container.querySelectorAll('button')).toHaveLength(5);
    expect(untranslatedText(document.body)).toEqual([]);

    // Search overlay with an empty-result query, then with results.
    act(() =>
      root.render(
        <SearchOverlay
          isOpen
          campaignPath="/camp"
          onClose={() => {}}
          onJumpToEvent={() => {}}
          onOpenNote={() => {}}
        />,
      ),
    );
    await flush();
    const input = container.querySelector('input[type="text"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'zzz' } });
    expect(container.textContent).toContain('⟦No results for “zzz”⟧');
    // Date text for events comes from the calendar formatter; skip the meta column.
    fireEvent.change(input, { target: { value: 'dragon' } });
    await flush();
    expect(container.querySelectorAll('.search-result').length).toBeGreaterThan(0);
    expect(
      untranslatedText(document.body, {
        allow: ['Dragon attack', 'Dragons', /dragon/i],
        skip: ['.search-result-meta'],
      }),
    ).toEqual([]);

    // Campaign load overlay: loading, loaded notification, error.
    const base = {
      progress: { percentage: 10, taskName: 'Task from main' },
      errorMessage: null,
      messages: ['Summary from main'],
      onDismissNotification: () => {},
    };
    act(() => root.render(<CampaignLoadOverlay {...base} result="loading" />));
    expect(untranslatedText(document.body, { allow: ['Task from main'] })).toEqual([]);
    act(() => root.render(<CampaignLoadOverlay {...base} result="error" />));
    expect(container.textContent).toContain('⟦Failed to load campaign⟧');
    expect(untranslatedText(document.body)).toEqual([]);
  });
});
