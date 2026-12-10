// @vitest-environment happy-dom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Root } from 'react-dom/client';
import { act } from 'react';
import { fireEvent } from '@testing-library/react';
import { createRootWithConfirm } from '../../../shared/confirm-dialog/__tests__/create-root-with-confirm';
import { installPseudoLocale } from '../../../../shared/i18n/__tests__/pseudo-locale';
import { untranslatedText } from '../../../i18n/__tests__/untranslated-text';
import {
  EMPTY_TRACK_LIBRARY,
  type SpecError,
  type TrackLibrary,
} from '../../../../shared/relationships';
import {
  RelationshipDisabledTracksProvider,
  RelationshipLibraryProvider,
} from '../../../relationships/library-context';
import { relationshipsData } from '../../../relationships/data';
import { RelationshipTracksSection } from '../relationship-tracks-section';
import { TrackKindHelp } from '../components/track-kind-help/track-kind-help';
import { newDraft } from '../domain/track-draft';
import { fieldErrorsFrom } from '../domain/track-draft-validation';
import { templateHelp } from '../domain/track-preview';

vi.mock('../../../relationships/data', () => ({
  relationshipsData: {
    saveTrack: vi.fn(),
    deleteTrack: vi.fn(),
    countCampaignsUsingTrack: vi.fn(),
    setTrackEnabled: vi.fn(),
    getDefaults: vi.fn(),
    setDefault: vi.fn(),
    onDefaultsChanged: vi.fn(),
  },
}));
vi.mock('../../../notes/data', () => ({
  notesData: { getEntityIndex: vi.fn().mockResolvedValue([]) },
}));

const data = vi.mocked(relationshipsData);

/** Track names and new-track defaults are user or built-in data, shown as written. */
const DATA_TEXT = [
  'PF2E Reputation',
  'Attitude',
  'Relationship tags',
  'Favour',
  'Rung 1',
  'Rung 2',
];

const favour = newDraft('numeric', EMPTY_TRACK_LIBRARY);
const library: TrackLibrary = {
  ...EMPTY_TRACK_LIBRARY,
  custom: [
    {
      id: 'cn01',
      name: 'Favour',
      kind: 'numeric',
      min: 0,
      max: 10,
      initial: 0,
      step: 1,
      showValue: true,
      bands: [{ key: 'liked', label: 'Liked', start: 0 }],
      actions: favour.actions,
    },
  ],
};

let container: HTMLDivElement;
let root: Root;
let restore: (() => Promise<void>) | undefined;

beforeEach(async () => {
  vi.clearAllMocks();
  data.getDefaults.mockResolvedValue({ holder: null, observer: null, value: null });
  data.onDefaultsChanged.mockReturnValue(() => {});
  data.countCampaignsUsingTrack.mockResolvedValue(2);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRootWithConfirm(container);
  await act(async () => {
    restore = await installPseudoLocale();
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

async function mount() {
  await act(async () =>
    root.render(
      <RelationshipLibraryProvider value={library}>
        <RelationshipDisabledTracksProvider value={[]}>
          <RelationshipTracksSection campaignPath="/c/alpha" onDirtyChange={() => {}} />
        </RelationshipDisabledTracksProvider>
      </RelationshipLibraryProvider>,
    ),
  );
}

const click = (el: Element) =>
  act(async () => {
    fireEvent.click(el);
  });

function button(label: string): HTMLElement {
  const found = Array.from(document.body.querySelectorAll<HTMLElement>('button')).find(
    (b) => b.getAttribute('aria-label') === label || b.textContent === label,
  );
  if (!found) throw new Error(`No button "${label}"`);
  return found;
}

function untranslated() {
  return untranslatedText(document.body, {
    allow: DATA_TEXT,
    // Previews render directive text as a note shows it.
    skip: ['.track-editor__previews'],
  });
}

describe('Track settings translation', () => {
  it('Every visible string in the Relationship tracks section and each kind of track editor is translated', async () => {
    await mount();
    expect(untranslated()).toEqual([]);

    // A custom numeric track with bands.
    await click(button('⟦Edit Favour⟧'));
    expect(document.querySelector('.track-editor')).not.toBeNull();
    expect(untranslated()).toEqual([]);
    await click(button('⟦Cancel⟧'));

    // New ordinal and categorical drafts, and the built-in tags track's options.
    for (const kind of ['ordinal', 'categorical']) {
      await act(async () => {
        fireEvent.change(document.querySelector('.track-settings__new select')!, {
          target: { value: kind },
        });
      });
      await click(button('⟦New track⟧'));
      expect(untranslated()).toEqual([]);
      await click(button('⟦Cancel⟧'));
    }
    await click(button('⟦Edit options for Relationship tags⟧'));
    expect(untranslated()).toEqual([]);
  });

  it('The delete confirmation and save warning are translated', async () => {
    await mount();
    await click(button('⟦Delete Favour⟧'));
    const confirm = document.querySelector('[role="dialog"]')!;
    expect(confirm.textContent).toContain('⟦In use by 2 campaigns.');
    expect(untranslated()).toEqual([]);
  });

  it('The track kinds help dialog is translated on every tab', async () => {
    await act(async () => root.render(<TrackKindHelp />));
    await click(button('⟦About track kinds⟧'));
    for (const tab of Array.from(document.querySelectorAll('[role="tab"]'))) {
      await click(tab);
      expect(untranslated()).toEqual([]);
    }
  });

  it('Track validation messages and template help are written in the current language', () => {
    const draft = newDraft('numeric', EMPTY_TRACK_LIBRARY);
    const errors: SpecError[] = [
      { code: 'empty-name' },
      { code: 'min-above-max' },
      { code: 'template-missing-role', detail: `${draft.actions[0].key}:amount` },
      { code: 'no-workspace' },
    ];
    for (const message of fieldErrorsFrom(errors, draft).values()) {
      expect(message).toMatch(/^⟦.*⟧$/);
    }
    expect(templateHelp('adjust', 'numeric')).toMatch(/^⟦Use .*⟦Steps⟧.*⟧$/);
  });
});
