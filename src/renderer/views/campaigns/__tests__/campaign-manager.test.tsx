// @vitest-environment happy-dom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import type { Campaign } from '../../../../types/global';
import { fireEvent } from '@testing-library/react';
import {
  installPseudoLocale,
  installTestLocale,
} from '../../../../shared/i18n/__tests__/pseudo-locale';
import { untranslatedText } from '../../../i18n/__tests__/untranslated-text';

// ---- Mock heavy deps before imports ----

const alertMock = vi.fn();
vi.mock('../../../shared/confirm-dialog/confirm-provider', () => ({
  useConfirm: () => ({ confirm: vi.fn().mockResolvedValue(true), alert: alertMock }),
}));

vi.mock('../../../theme', () => ({
  ThemeProvider: {
    get: vi.fn().mockReturnValue({
      bootstrap: {
        bg: '#000',
        text: '#fff',
        textDim: '#aaa',
        textMuted: '#888',
        dimLabel: '#666',
        cardBg: '#111',
        cardBorder: '#222',
        hoverBorder: '#333',
        primary: '#444',
        primaryActive: '#555',
        warning: '#fa0',
      },
    }),
  },
}));

vi.mock('../../../../assets/images/TTT.svg', () => ({ default: 'ttt.svg' }));

// ---- Imports after mocks ----

import { CampaignManager } from '../campaign-manager';
import { i18n } from '../../../i18n';

// ---- fsApi stub ----

const fsApiStub = {
  getAppVersion: vi.fn().mockResolvedValue('1.0.0'),
  onUpdateAvailable: vi.fn().mockReturnValue(() => {}),
};

// ---- Test harness ----

let container: HTMLDivElement;
let root: Root;

function setup() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
}

function teardown() {
  act(() => root.unmount());
  container.remove();
}

/** Flush pending async microtasks through React. */
async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

function renderManager(
  overrides: {
    onCreate?: (name: string, desc: string) => Promise<{ success: boolean; error?: string }>;
    campaigns?: Campaign[];
  } = {},
) {
  const onOpen = vi.fn();
  const onCreate = overrides.onCreate ?? vi.fn().mockResolvedValue({ success: true });
  const onChangeDir = vi.fn();

  act(() => {
    root.render(
      <CampaignManager
        campaigns={overrides.campaigns ?? []}
        onOpen={onOpen}
        onCreate={onCreate}
        onChangeDir={onChangeDir}
        rootDir="/fake/root"
      />,
    );
  });

  return { onOpen, onCreate, onChangeDir };
}

/** Open the create form by clicking the "Start New Campaign" card. */
async function openCreateForm() {
  // The create card is the first child of main
  const createCard = container.querySelector<HTMLDivElement>('main > div:first-child');
  expect(createCard).not.toBeNull();
  await act(async () => {
    createCard!.click();
  });
}

/** Type a campaign name into the name input field. */
async function typeName(name: string) {
  const input = container.querySelector<HTMLInputElement>('input[placeholder="Campaign Name"]');
  expect(input).not.toBeNull();
  await act(async () => {
    fireEvent.change(input!, { target: { value: name } });
  });
}

/** Submit the create campaign form. */
async function submitForm() {
  const form = container.querySelector('form');
  expect(form).not.toBeNull();
  await act(async () => {
    fireEvent.submit(form!);
  });
}

// ---- Tests ----

describe('CampaignManager', () => {
  beforeEach(() => {
    alertMock.mockReset().mockResolvedValue(undefined);
    vi.clearAllMocks();
    Object.defineProperty(window, 'fsApi', {
      value: fsApiStub,
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    teardown();
  });

  it('shows an in-app alert when campaign creation fails', async () => {
    setup();
    const onCreate = vi.fn().mockResolvedValue({ success: false, error: 'boom' });
    renderManager({ onCreate });

    await openCreateForm();
    await typeName('My Campaign');
    await submitForm();
    await flush();

    expect(alertMock).toHaveBeenCalledTimes(1);
    const callArg = alertMock.mock.calls[0][0] as { title?: string; message: string };
    expect(callArg.message).toContain('boom');
  });

  it('does not alert when creation succeeds', async () => {
    setup();
    const onCreate = vi.fn().mockResolvedValue({ success: true });
    renderManager({ onCreate });

    await openCreateForm();
    await typeName('My Campaign');
    await submitForm();
    await flush();

    expect(alertMock).not.toHaveBeenCalled();
  });

  it("The campaign manager's Language select lists every locale by its own name", async () => {
    // A second locale is injected: only English ships today.
    const restoreLocale = installTestLocale('de', { common: { languageName: 'Deutsch' } });
    try {
      setup();
      renderManager();
      await flush();

      const select = container.querySelector<HTMLSelectElement>('select[aria-label="Language"]');
      expect(select).not.toBeNull();
      expect([...select!.options].map((o) => o.textContent)).toEqual(['English', 'Deutsch']);
      expect(select!.value).toBe('en');
    } finally {
      await restoreLocale();
      teardown();
    }
  });

  it('Switching language in the campaign manager re-renders every string on it', async () => {
    const campaigns: Campaign[] = [
      {
        id: 'c1',
        name: 'Saltmarsh',
        description: 'Smugglers',
        folderName: 'saltmarsh',
        path: '/r/saltmarsh',
      },
    ];
    const releasePage = { kind: 'release-page', url: 'https://example.test/release' };
    let announce: (info: unknown) => void = () => {};
    fsApiStub.onUpdateAvailable.mockImplementation((cb: (info: unknown) => void) => {
      announce = cb;
      return () => {};
    });
    setup();
    renderManager({ campaigns });
    await flush();
    await openCreateForm();
    await act(async () => {
      announce({ version: '9.9.9', releaseNotes: 'Notes', install: releasePage });
    });
    await act(async () => {
      [...container.querySelectorAll('button')]
        .find((b) => b.textContent === 'Update available')!
        .click();
    });
    const restore = await installPseudoLocale();
    await act(async () => {
      await i18n.changeLanguage(i18n.language);
    });

    try {
      expect(
        untranslatedText(document.body, {
          allow: [
            'Saltmarsh',
            'Smugglers',
            'saltmarsh',
            '/fake/root',
            'English',
            'Notes',
            'TableTop Timeline',
          ],
        }),
      ).toEqual([]);
    } finally {
      await act(restore);
    }
  });
});
