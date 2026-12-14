// @vitest-environment happy-dom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Root } from 'react-dom/client';
import { createRootWithConfirm } from '../../../shared/confirm-dialog/__tests__/create-root-with-confirm';
import { act } from 'react';
import { fireEvent, within } from '@testing-library/react';
import {
  EMPTY_TRACK_LIBRARY,
  type LibraryEditResult,
  type RelationshipDefaults,
  type TrackLibrary,
  type TrackSpec,
} from '../../../../shared/relationships';
import {
  RelationshipDisabledTracksProvider,
  RelationshipLibraryProvider,
} from '../../../relationships/library-context';
import { relationshipsData } from '../../../relationships/data';
import { notesData } from '../../../notes/data';
import { RelationshipTracksSection } from '../relationship-tracks-section';
import { newDraft } from '../domain/track-draft';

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

// The built-in Attitude track's id.
const ATTITUDE_ID = 'at01';
const data = vi.mocked(relationshipsData);
const onDirtyChange = vi.fn();

let container: HTMLDivElement;
let root: Root;

function newSpec() {
  const draft = newDraft('numeric', EMPTY_TRACK_LIBRARY);
  if (draft.kind !== 'numeric') throw new Error('unreachable');
  return {
    id: draft.id,
    name: draft.name,
    kind: 'numeric' as const,
    min: null,
    max: null,
    initial: 0,
    step: 1,
    showValue: true,
    actions: draft.actions,
  };
}

const library: TrackLibrary = {
  ...EMPTY_TRACK_LIBRARY,
  custom: [{ ...newSpec(), id: 'cn01', name: 'Favour' }],
};

/** What main answers to a save: the library with the spec stored in it. */
function stored(spec: TrackSpec): LibraryEditResult {
  return {
    ok: true,
    library: { ...library, custom: [...library.custom.filter((t) => t.id !== spec.id), spec] },
  };
}

async function mount(disabled: string[] = [], value: TrackLibrary = library) {
  await act(async () =>
    root.render(
      <RelationshipLibraryProvider value={value}>
        <RelationshipDisabledTracksProvider value={disabled}>
          <RelationshipTracksSection campaignPath="/c/alpha" onDirtyChange={onDirtyChange} />
        </RelationshipDisabledTracksProvider>
      </RelationshipLibraryProvider>,
    ),
  );
  return within(container);
}

const click = (el: HTMLElement) =>
  act(async () => {
    fireEvent.click(el);
  });

const dialog = () => within(document.querySelector('[role="dialog"]') as HTMLElement);

beforeEach(() => {
  vi.clearAllMocks();
  let defaults: RelationshipDefaults = { holder: null, observer: null, value: null };
  let announce: (next: RelationshipDefaults) => void = () => {};
  data.getDefaults.mockImplementation(async () => defaults);
  data.onDefaultsChanged.mockImplementation((cb) => {
    announce = cb;
    return () => {};
  });
  // Main stores the default and announces all three, as `relationships:setDefault` does.
  data.setDefault.mockImplementation(async (key, value) => {
    defaults = { ...defaults, [key]: value };
    announce(defaults);
  });
  data.countCampaignsUsingTrack.mockResolvedValue(0);
  data.setTrackEnabled.mockResolvedValue(undefined);
  data.saveTrack.mockImplementation(async (spec) => stored(spec));
  data.deleteTrack.mockResolvedValue({ ok: true, library: EMPTY_TRACK_LIBRARY });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRootWithConfirm(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function rename(ui: ReturnType<typeof within>, name: string) {
  await click(ui.getByRole('button', { name: 'Edit Favour' }));
  await act(async () => {
    fireEvent.change(ui.getByLabelText('Name'), { target: { value: name } });
  });
}

describe('RelationshipTracksSection', () => {
  it('sets the defaults for new directives above the track list: holder, observer and value', async () => {
    vi.mocked(notesData.getEntityIndex).mockResolvedValueOnce([
      { id: 'pa01', path: 'notes/party/the-party.md', title: 'The Party', type: 'note' },
      { id: 'sg01', path: 'notes/factions/silver-guild.md', title: 'Silver Guild', type: 'note' },
    ] as never);
    const ui = await mount();
    const group = within(ui.getByRole('region', { name: 'Defaults for new directives' }));
    expect(
      group.getByText('New directives start with these filled in. You can still change them.'),
    ).toBeTruthy();
    // The group sits above the list, outside every track row.
    const list = container.querySelector('ul')!;
    const region = ui.getByRole('region', { name: 'Defaults for new directives' });
    expect(region.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(region.closest('li')).toBeNull();
    expect(group.getAllByText('None')).toHaveLength(2);

    for (const [label, query, id] of [
      ['holder', 'Party', 'pa01'],
      ['observer', 'Silver', 'sg01'],
    ]) {
      await click(group.getByRole('button', { name: `Choose default ${label}` }));
      await act(async () => {
        fireEvent.change(container.querySelector('.searchable-picker-input')!, {
          target: { value: query },
        });
      });
      await act(async () => {
        fireEvent.mouseDown(container.querySelector('.searchable-picker-row')!);
      });
      expect(data.setDefault).toHaveBeenCalledWith(label, id);
    }
    expect(group.getByText('The Party')).toBeTruthy();
    expect(group.getByText('Silver Guild')).toBeTruthy();

    // The value saves on blur or Enter, not per keystroke.
    const value = group.getByLabelText('Value') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(value, { target: { value: '1' } });
    });
    expect(data.setDefault).not.toHaveBeenCalledWith('value', expect.anything());
    await act(async () => {
      fireEvent.blur(value);
    });
    expect(data.setDefault).toHaveBeenLastCalledWith('value', '1');
    await act(async () => {
      fireEvent.change(value, { target: { value: '2' } });
    });
    await act(async () => {
      fireEvent.keyDown(value, { key: 'Enter' });
    });
    expect(data.setDefault).toHaveBeenLastCalledWith('value', '2');
    expect(value.value).toBe('2');

    await click(group.getByRole('button', { name: 'Clear default observer' }));
    expect(data.setDefault).toHaveBeenLastCalledWith('observer', null);
    expect(group.queryByText('Silver Guild')).toBeNull();
    expect(group.getByText('The Party')).toBeTruthy();
  });

  it('every track is listed with name, kind, built-in marker and an enabled toggle, on by default', async () => {
    const ui = await mount();
    for (const [name, kind] of [
      ['Attitude', 'Ordinal'],
      ['PF2E Reputation', 'Numeric'],
      ['Relationship tags', 'Tags'],
      ['Favour', 'Numeric'],
    ]) {
      const toggle = ui.getByRole('switch', { name: `Enabled in this campaign: ${name}` });
      expect(toggle.getAttribute('aria-checked')).toBe('true');
      const row = toggle.closest('li') as HTMLElement;
      expect(row.textContent).toContain(name);
      expect(row.textContent).toContain(kind);
    }
    expect(ui.getAllByText('Built-in').length).toBeGreaterThanOrEqual(3);
    expect(ui.getByRole('switch', { name: /Favour/ }).closest('li')!.textContent).not.toContain(
      'Built-in',
    );
  });

  it("turning a track off saves it to this campaign's disabled list", async () => {
    const ui = await mount();
    await click(ui.getByRole('switch', { name: 'Enabled in this campaign: Attitude' }));
    expect(data.setTrackEnabled).toHaveBeenCalledWith(ATTITUDE_ID, false);
  });

  it('built-in tracks offer Clone but not Edit or Delete; Relationship tags also offers editing its options', async () => {
    const ui = await mount();
    expect(ui.getByRole('button', { name: 'Clone Attitude' })).toBeTruthy();
    expect(ui.queryByRole('button', { name: 'Edit Attitude' })).toBeNull();
    expect(ui.queryByRole('button', { name: 'Edit options for Attitude' })).toBeNull();
    expect(ui.queryByRole('button', { name: 'Delete Attitude' })).toBeNull();
    expect(ui.getByRole('button', { name: 'Edit options for Relationship tags' })).toBeTruthy();
    expect(ui.queryByRole('button', { name: 'Delete Relationship tags' })).toBeNull();
    expect(ui.getByRole('button', { name: 'Edit Favour' })).toBeTruthy();
    expect(ui.getByRole('button', { name: 'Delete Favour' })).toBeTruthy();
  });

  it('saving a track used by campaigns warns with the count before saving', async () => {
    data.countCampaignsUsingTrack.mockResolvedValue(2);
    const ui = await mount();
    await rename(ui, 'Boon');

    await click(ui.getByRole('button', { name: 'Save' }));
    expect(dialog().getByText(/Used by 2 campaigns\. This changes the track/)).toBeTruthy();
    expect(data.saveTrack).not.toHaveBeenCalled();

    await click(dialog().getByRole('button', { name: 'Cancel' }));
    expect(data.saveTrack).not.toHaveBeenCalled();

    await click(ui.getByRole('button', { name: 'Save' }));
    await click(dialog().getByRole('button', { name: 'OK' }));
    expect(data.saveTrack).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'cn01', name: 'Boon' }),
    );
  });

  it("deleting a track used in 2 campaigns warns 'in use by 2 campaigns' and then deletes it", async () => {
    data.countCampaignsUsingTrack.mockResolvedValue(2);
    const ui = await mount();
    await click(ui.getByRole('button', { name: 'Delete Favour' }));
    expect(dialog().getByText(/In use by 2 campaigns/)).toBeTruthy();
    expect(data.deleteTrack).not.toHaveBeenCalled();
    await click(dialog().getByRole('button', { name: 'Delete' }));
    expect(data.deleteTrack).toHaveBeenCalledWith('cn01');
  });

  it('collapsing a row with unsaved changes asks to discard', async () => {
    const ui = await mount();
    await rename(ui, 'Boon');
    await click(ui.getByRole('button', { name: 'Edit Favour' }));
    expect(dialog().getByText('Discard unsaved changes?')).toBeTruthy();
    await click(dialog().getByRole('button', { name: 'Cancel' }));
    expect(ui.getByLabelText('Name')).toBeTruthy();

    await click(ui.getByRole('button', { name: 'Edit Favour' }));
    await click(dialog().getByRole('button', { name: 'Discard' }));
    expect(ui.queryByLabelText('Name')).toBeNull();
  });

  it('a declined save warning keeps the draft dirty and unsaved', async () => {
    data.countCampaignsUsingTrack.mockResolvedValue(1);
    const ui = await mount();
    await rename(ui, 'Boon');

    await click(ui.getByRole('button', { name: 'Save' }));
    await click(dialog().getByRole('button', { name: 'Cancel' }));

    expect(data.saveTrack).not.toHaveBeenCalled();
    expect((ui.getByLabelText('Name') as HTMLInputElement).value).toBe('Boon');
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    await click(ui.getByRole('button', { name: 'Edit Favour' }));
    expect(dialog().getByText('Discard unsaved changes?')).toBeTruthy();
  });

  it('switching to another row while dirty asks first', async () => {
    const ui = await mount();
    await rename(ui, 'Boon');

    await click(ui.getByRole('button', { name: 'Edit options for Relationship tags' }));
    expect(dialog().getByText('Discard unsaved changes?')).toBeTruthy();
    await click(dialog().getByRole('button', { name: 'Cancel' }));
    expect((ui.getByLabelText('Name') as HTMLInputElement).value).toBe('Boon');

    await click(ui.getByRole('button', { name: 'Edit options for Relationship tags' }));
    await click(dialog().getByRole('button', { name: 'Discard' }));
    expect((ui.getByLabelText('Name') as HTMLInputElement).value).toBe('Relationship tags');
  });

  it('deleting the track whose editor is open closes the editor', async () => {
    const ui = await mount();
    await click(ui.getByRole('button', { name: 'Edit Favour' }));
    expect(ui.getByLabelText('Name')).toBeTruthy();

    await click(ui.getByRole('button', { name: 'Delete Favour' }));
    await click(dialog().getByRole('button', { name: 'Delete' }));

    expect(data.deleteTrack).toHaveBeenCalledWith('cn01');
    expect(ui.queryByLabelText('Name')).toBeNull();
  });

  it('a new track saves with no warning', async () => {
    data.countCampaignsUsingTrack.mockResolvedValue(2);
    const ui = await mount();
    await click(ui.getByRole('button', { name: 'New track' }));

    await click(ui.getByRole('button', { name: 'Save' }));

    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(data.countCampaignsUsingTrack).not.toHaveBeenCalled();
    expect(data.saveTrack).toHaveBeenCalledWith(expect.objectContaining({ name: 'New track' }));
  });

  it('clone opens an unsaved copy in the editor', async () => {
    data.countCampaignsUsingTrack.mockResolvedValue(2);
    const withAdditions: TrackLibrary = {
      ...library,
      optionAdditions: { tg01: [{ key: 'rival', label: 'rival', mutual: true }] },
    };
    const ui = await mount([], withAdditions);

    await click(ui.getByRole('button', { name: 'Clone Relationship tags' }));

    expect(data.saveTrack).not.toHaveBeenCalled();
    expect((ui.getByLabelText('Name') as HTMLInputElement).value).toBe('Relationship tags copy');
    await click(ui.getByRole('button', { name: 'Save' }));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    const saved = data.saveTrack.mock.calls[0][0];
    expect(saved.id).not.toBe('tg01');
    expect(saved.name).toBe('Relationship tags copy');
    expect(saved.kind === 'categorical' && saved.options.map((o) => o.label)).toContain('rival');
  });

  it('after a save the editor shows the track as main stored it', async () => {
    data.saveTrack.mockImplementation(async (spec) => stored({ ...spec, name: 'Boon (stored)' }));
    const ui = await mount();
    await rename(ui, 'Boon');

    await click(ui.getByRole('button', { name: 'Save' }));

    expect((ui.getByLabelText('Name') as HTMLInputElement).value).toBe('Boon (stored)');
  });

  it("the editor's fields are disabled while a save is in flight", async () => {
    let finish: (result: LibraryEditResult) => void = () => undefined;
    data.saveTrack.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const ui = await mount();
    await rename(ui, 'Boon');
    // A disabled fieldset disables every control in it; happy-dom does not apply that itself.
    const fields = () => ui.getByLabelText('Name').closest('fieldset') as HTMLFieldSetElement;

    await click(ui.getByRole('button', { name: 'Save' }));
    expect(fields().disabled).toBe(true);

    await act(async () => finish(stored({ ...library.custom[0], name: 'Boon' })));
    expect(fields().disabled).toBe(false);
  });

  it('a failed delete shows an alert; a declined delete shows nothing', async () => {
    data.deleteTrack.mockResolvedValue({ ok: false, errors: [{ code: 'no-workspace' }] });
    const ui = await mount();

    await click(ui.getByRole('button', { name: 'Delete Favour' }));
    await click(dialog().getByRole('button', { name: 'Cancel' }));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(data.deleteTrack).not.toHaveBeenCalled();

    await click(ui.getByRole('button', { name: 'Delete Favour' }));
    await click(dialog().getByRole('button', { name: 'Delete' }));
    expect(dialog().getByText('The track could not be deleted.')).toBeTruthy();
  });

  it('a failed enable toggle shows an alert', async () => {
    data.setTrackEnabled.mockRejectedValue(new Error('disk full'));
    const ui = await mount();

    await click(ui.getByRole('switch', { name: 'Enabled in this campaign: Attitude' }));

    expect(dialog().getByText('The track could not be turned off.')).toBeTruthy();
  });
});
