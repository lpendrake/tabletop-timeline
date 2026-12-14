// @vitest-environment happy-dom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Root } from 'react-dom/client';
import { createRootWithConfirm } from '../../../shared/confirm-dialog/__tests__/create-root-with-confirm';
import { act } from 'react';
import { fireEvent, within } from '@testing-library/react';
import {
  attitudeSpec,
  cloneTrack,
  EMPTY_TRACK_LIBRARY,
  relationshipTagsSpec,
  type SpecError,
  type TrackSpec,
} from '../../../../shared/relationships';
import { relationshipPreviewExtensions } from '../../../relationships/editor/extensions';
import { TrackEditor } from '../components/track-editor/track-editor';
import { draftFromSpec } from '../domain/track-draft';
import type { PreviewSample } from '../domain/track-preview';

vi.mock('../../../relationships/editor/extensions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../relationships/editor/extensions')>();
  return { ...actual, relationshipPreviewExtensions: vi.fn(actual.relationshipPreviewExtensions) };
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRootWithConfirm(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const onSave = vi.fn<(spec: TrackSpec) => Promise<SpecError[] | null>>();
const onCancel = vi.fn();
const onDirtyChange = vi.fn<(dirty: boolean) => void>();
const lastDirty = () => onDirtyChange.mock.calls.at(-1)?.[0];

function mount(
  spec: TrackSpec,
  sample: PreviewSample | null = { holder: 'ab01', observer: 'ab02' },
) {
  const library = { ...EMPTY_TRACK_LIBRARY, custom: [spec] };
  onSave.mockReset().mockResolvedValue(null);
  onCancel.mockReset();
  onDirtyChange.mockReset();
  act(() =>
    root.render(
      <TrackEditor
        draft={draftFromSpec(spec, library)}
        library={library}
        sample={sample}
        entityLabels={new Map([['ab01', 'Sera']])}
        onSave={onSave}
        onCancel={onCancel}
        onDirtyChange={onDirtyChange}
      />,
    ),
  );
  return within(container);
}

const clone = (id: string) => cloneTrack(EMPTY_TRACK_LIBRARY, id, 'zz99');
const type = (el: HTMLElement, value: string) =>
  act(() => void fireEvent.change(el, { target: { value } }));
const click = (el: HTMLElement) => act(() => void fireEvent.click(el));
const input = (el: HTMLElement) => el as HTMLInputElement;

describe('TrackEditor', () => {
  it('Save is disabled while any field is invalid and shows the message beside the field', () => {
    const ui = mount(clone('rp01'));
    const save = ui.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    expect(save.disabled).toBe(false);

    const step = ui.getByLabelText('Step');
    type(step, '0');
    expect(save.disabled).toBe(true);
    expect(step.getAttribute('aria-invalid')).toBe('true');
    const message = ui.getByText('Step must be more than 0.');
    expect(step.getAttribute('aria-describedby')).toBe(message.id);

    type(step, '1');
    expect(save.disabled).toBe(false);
    expect(ui.queryByText('Step must be more than 0.')).toBeNull();
  });

  it('editing a template updates the filled and empty previews live', () => {
    const ui = mount(clone('rp01'));
    const previews = () => ({
      filled: ui.getAllByLabelText('Filled preview')[0].textContent,
      empty: ui.getAllByLabelText('Empty preview')[0].textContent,
    });
    expect(previews().filled).toContain('example reason');
    type(
      ui.getByLabelText('Action 1 template'),
      '{holder} wins {amount} standing with {observer} — {reason}',
    );
    expect(previews().filled).toContain('Sera wins 1 standing');
    expect(previews().empty).toContain('wins');
    expect(previews().empty).not.toContain('example reason');
  });

  it("a saved action's kind selector is read-only", () => {
    const ui = mount(clone('rp01'));
    expect((ui.getByLabelText('Action 1 kind') as HTMLSelectElement).disabled).toBe(true);
    click(ui.getByRole('button', { name: '+ Add action' }));
    expect((ui.getByLabelText('Action 3 kind') as HTMLSelectElement).disabled).toBe(false);
  });

  it('rungs can be reordered with buttons and the saved spec keeps their keys', async () => {
    const ui = mount(clone('at01'));
    click(ui.getByRole('button', { name: 'Move Hostile down' }));
    await act(async () => void fireEvent.click(ui.getByRole('button', { name: 'Save' })));
    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = onSave.mock.calls[0][0];
    if (saved.kind !== 'ordinal') throw new Error('expected ordinal');
    expect(saved.rungs.map((r) => r.key)).toEqual([
      'unfriendly',
      'hostile',
      ...attitudeSpec.rungs.slice(2).map((r) => r.key),
    ]);
  });

  it('Relationship tags shows seeded options locked and lets added options be edited', () => {
    const ui = mount(relationshipTagsSpec);
    expect(input(ui.getByLabelText('Option 1 label')).disabled).toBe(true);
    expect((ui.getByRole('button', { name: 'Remove member' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(input(ui.getByLabelText('Name')).disabled).toBe(true);

    click(ui.getByRole('button', { name: '+ Add option' }));
    const position = relationshipTagsSpec.options.length + 1;
    const added = ui.getByLabelText(`Option ${position} label`);
    expect(input(added).disabled).toBe(false);
    type(added, 'Rival');
    expect(input(ui.getByLabelText(`Option ${position} label`)).value).toBe('Rival');
    expect((ui.getByRole('button', { name: 'Remove Rival' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it('Cancel discards the draft', () => {
    const ui = mount(clone('rp01'));
    type(ui.getByLabelText('Step'), '2');
    click(ui.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('errors returned by a failed save are shown beside their fields', async () => {
    const ui = mount(clone('at01'));
    onSave.mockResolvedValue([{ code: 'duplicate-rung-label', detail: 'hostile' }]);
    await act(async () => void fireEvent.click(ui.getByRole('button', { name: 'Save' })));
    expect(ui.getByText(/Another rung is already called/)).toBeTruthy();
    onSave.mockResolvedValue([{ code: 'deleted-id' }]);
    type(ui.getByLabelText('Name'), 'Renamed');
    await act(async () => void fireEvent.click(ui.getByRole('button', { name: 'Save' })));
    expect(ui.getByText('This track was deleted and its id cannot be reused.')).toBeTruthy();
  });

  it('typing in fields the previews do not read does not rebuild action previews', () => {
    const ui = mount(clone('rp01'));
    const builds = vi.mocked(relationshipPreviewExtensions);
    const before = builds.mock.calls.length;
    expect(before).toBeGreaterThan(0);
    type(ui.getByLabelText('Step'), '2');
    type(ui.getByLabelText('Min'), '-5');
    expect(builds.mock.calls.length).toBe(before);
    // The block shows its action's label, so only that action's preview is rebuilt.
    type(ui.getByLabelText('Action 2 label'), 'Renamed');
    expect(builds.mock.calls.length).toBe(before + 1);
    type(ui.getByLabelText('Action 1 template'), '{holder} wins {amount} — {reason} {observer}');
    expect(builds.mock.calls.length).toBeGreaterThan(before);
  });

  it('previews update when the options change', () => {
    const ui = mount(relationshipTagsSpec);
    const builds = vi.mocked(relationshipPreviewExtensions);
    const before = builds.mock.calls.length;
    click(ui.getByRole('button', { name: '+ Add option' }));
    expect(builds.mock.calls.length).toBeGreaterThan(before);
  });

  it('without notes, the filled preview names the holder and observer generically', () => {
    const ui = mount(clone('rp01'), null);
    const filled = ui.getAllByLabelText('Filled preview')[0].textContent ?? '';
    expect(filled).not.toContain('Unknown note');
    expect(filled).toContain('Holder');
    expect(filled).toContain('Observer');
  });

  it('dirty clears after a successful save', async () => {
    const ui = mount(clone('rp01'));
    type(ui.getByLabelText('Step'), '2');
    expect(lastDirty()).toBe(true);
    await act(async () => void fireEvent.click(ui.getByRole('button', { name: 'Save' })));
    expect(lastDirty()).toBe(false);
  });

  it('dirty stays set after a failed save', async () => {
    const ui = mount(clone('at01'));
    onSave.mockResolvedValue([{ code: 'duplicate-rung-label', detail: 'hostile' }]);
    type(ui.getByLabelText('Rung 1 name'), 'Other');
    await act(async () => void fireEvent.click(ui.getByRole('button', { name: 'Save' })));
    expect(lastDirty()).toBe(true);
  });

  it('onDirtyChange reports true after an edit and false once the editor unmounts', () => {
    const ui = mount(clone('rp01'));
    expect(lastDirty()).toBe(false);
    type(ui.getByLabelText('Step'), '2');
    expect(lastDirty()).toBe(true);
    act(() => root.render(null));
    expect(lastDirty()).toBe(false);
  });

  it('errors from a save that resolve after a further edit are ignored', async () => {
    const ui = mount(clone('at01'));
    let resolveSave: (errors: SpecError[]) => void = () => undefined;
    onSave.mockReturnValue(new Promise((resolve) => (resolveSave = resolve)));
    await act(async () => void fireEvent.click(ui.getByRole('button', { name: 'Save' })));
    type(ui.getByLabelText('Name'), 'Edited meanwhile');
    await act(async () => resolveSave([{ code: 'duplicate-rung-label', detail: 'hostile' }]));
    expect(ui.queryByText(/Another rung is already called/)).toBeNull();
  });
});
