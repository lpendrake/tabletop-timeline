// @vitest-environment happy-dom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import type { Root } from 'react-dom/client';
import { act } from 'react';
import { fireEvent } from '@testing-library/react';
import { createRootWithConfirm } from '../../../shared/confirm-dialog/__tests__/create-root-with-confirm';
import { installPseudoLocale } from '../../../../shared/i18n/__tests__/pseudo-locale';
import { untranslatedText } from '../../../i18n/__tests__/untranslated-text';
import { DUMMY_TEMPLATES } from '../domain/dummy-templates';
import { CampaignSettingsModal } from '../campaign-settings-modal';
import { GeneralSection } from '../general-section';
import { Footer } from '../../../components/footer';
import type { Campaign } from '../../../../types/global';

Element.prototype.scrollIntoView = vi.fn();

const campaigns: Campaign[] = [
  {
    id: 'c1',
    name: 'Alpha Campaign',
    description: '',
    folderName: 'alpha',
    path: '/campaigns/alpha',
  },
];

let container: HTMLDivElement;
let root: Root;
let restore: (() => Promise<void>) | undefined;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRootWithConfirm(container);
  Object.defineProperty(window, 'fsApi', {
    configurable: true,
    value: {
      getWorkspaceDefaultTheme: vi.fn().mockResolvedValue('dark-pathfinder'),
      setWorkspaceDefaultTheme: vi.fn().mockResolvedValue(undefined),
      getCampaignTheme: vi.fn().mockResolvedValue(null),
      setCampaignTheme: vi.fn().mockResolvedValue(undefined),
      getCampaignThemeOverrides: vi.fn().mockResolvedValue({}),
      getCampaignDefaultView: vi.fn().mockResolvedValue(null),
      setCampaignDefaultView: vi.fn().mockResolvedValue(undefined),
      buildIndex: vi.fn().mockResolvedValue([]),
      getRelationshipDefaults: vi
        .fn()
        .mockResolvedValue({ holder: null, observer: null, value: null }),
      setRelationshipDefault: vi.fn().mockResolvedValue(undefined),
      onRelationshipDefaultsChanged: vi.fn().mockReturnValue(() => {}),
      getRelationshipTracks: vi
        .fn()
        .mockResolvedValue({ custom: [], optionAdditions: {}, deleted: [] }),
      onRelationshipsChanged: vi.fn().mockReturnValue(() => {}),
    },
  });
});

afterEach(async () => {
  act(() => root.unmount());
  container.remove();
  await act(async () => {
    await restore?.();
  });
  restore = undefined;
});

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

function renderModal() {
  root.render(
    <CampaignSettingsModal
      campaignName="Test Campaign"
      onClose={() => {}}
      campaigns={campaigns}
      activeCampaign={campaigns[0]}
      rootDir="/root"
    />,
  );
}

describe('Settings translation', () => {
  it('Every visible string in the settings modal, including mock-up section labels, is translated', async () => {
    await act(async () => {
      restore = await installPseudoLocale();
    });
    act(renderModal);
    await flush();

    expect(
      untranslatedText(document.body, {
        allow: [
          'Test Campaign',
          'templates',
          'Ctrl+F',
          'Alpha Campaign',
          'Gregorian',
          'Golarian',
          'Harptos (Faerûn)',
          'Darkfinder',
          'Lightfinder',
          ...DUMMY_TEMPLATES.map((tpl) => tpl.name),
        ],
        // The Relationship tracks section is translated in the next commit.
        skip: ['.cm-content', '#relationship-tracks'],
      }),
    ).toEqual([]);
  });

  it('The footer and General settings show the same view names from one source', async () => {
    await act(async () => {
      restore = await installPseudoLocale();
    });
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
    fireEvent.click(container.querySelector('button[aria-expanded]')!);
    const expected = ['⟦Notes⟧', '⟦Relationships⟧', '⟦Timeline⟧'];
    const footerNames = Array.from(container.querySelectorAll('button'))
      .map((b) => b.textContent ?? '')
      .filter((text) => expected.includes(text));
    expect([...footerNames].sort()).toEqual(expected);

    act(() => root.render(<GeneralSection activeCampaign={campaigns[0]} />));
    await flush();

    const select = document.getElementById('general-default-view') as HTMLSelectElement;
    const generalNames = Array.from(select.options).map((o) => o.textContent ?? '');
    expect([...generalNames].sort()).toEqual(expected);
  });
});
