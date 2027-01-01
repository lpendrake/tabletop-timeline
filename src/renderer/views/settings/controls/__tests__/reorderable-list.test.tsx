// @vitest-environment happy-dom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { createEvent, fireEvent } from '@testing-library/react';
import { ReorderableList } from '../reorderable-list';

let container: HTMLDivElement;
let root: Root;

interface Extras {
  onRemove?: (index: number) => void;
  canRemove?: (item: string, index: number) => boolean;
  onAdd?: () => void;
}

function renderList(
  reorderable: boolean,
  onMove = vi.fn(),
  extras: Extras = {},
  items = ['Alpha', 'Beta', 'Gamma'],
) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <ReorderableList
        items={items}
        getKey={(s) => s}
        renderItem={(s) => <span>{s}</span>}
        onMove={onMove}
        reorderable={reorderable}
        itemLabel={(s) => s}
        addLabel="Item"
        {...extras}
      />,
    ),
  );
  return onMove;
}

function dataTransferStub() {
  const store = new Map<string, string>();
  return {
    setData: (type: string, value: string) => store.set(type, value),
    getData: (type: string) => store.get(type) ?? '',
    get types() {
      return [...store.keys()];
    },
    effectAllowed: 'none',
    dropEffect: 'none',
  };
}

/** happy-dom drag events ignore `clientY` in their init, so it is defined on the event itself. */
function dragEventAt(type: string, clientY: number, dataTransfer: unknown) {
  const event = createEvent(type, container, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clientY', { value: clientY });
  Object.defineProperty(event, 'dataTransfer', { value: dataTransfer });
  return event;
}

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('ReorderableList', () => {
  it('up is disabled on the first row and down on the last', () => {
    renderList(true);
    const btn = (name: string) =>
      container.querySelector(`button[aria-label="${name}"]`) as HTMLButtonElement;
    expect(btn('Move Alpha up').disabled).toBe(true);
    expect(btn('Move Alpha down').disabled).toBe(false);
    expect(btn('Move Gamma up').disabled).toBe(false);
    expect(btn('Move Gamma down').disabled).toBe(true);
  });

  it('dropping a dragged row above another reorders the list', () => {
    const onMove = renderList(true);
    const handles = container.querySelectorAll('.reorderable-list__handle');
    const rows = container.querySelectorAll('.reorderable-list__row');
    const dataTransfer = dataTransferStub();
    // The pointer (clientY 0) is above the middle of the first row, so the drop lands before it.
    rows[0].getBoundingClientRect = () => ({ top: 10, height: 20 }) as DOMRect;
    fireEvent.dragStart(handles[2], { dataTransfer });
    fireEvent(rows[0], dragEventAt('dragover', 0, dataTransfer));
    fireEvent(rows[0], dragEventAt('drop', 0, dataTransfer));
    expect(onMove).toHaveBeenCalledWith(2, 0);
  });

  it('ignores drags that do not carry the settings list type', () => {
    const onMove = renderList(true);
    const rows = container.querySelectorAll('.reorderable-list__row');
    const dataTransfer = dataTransferStub();
    dataTransfer.setData('text/plain', '2');
    fireEvent.dragOver(rows[0], { dataTransfer });
    fireEvent.drop(rows[0], { dataTransfer });
    expect(onMove).not.toHaveBeenCalled();
  });

  it('rows are not draggable and have no move buttons when reorderable is false', () => {
    renderList(false);
    expect(container.querySelectorAll('[draggable="true"]').length).toBe(0);
    expect(container.querySelector('button[aria-label^="Move"]')).toBeNull();
  });

  it('clicking Move down calls onMove(i, i+1)', () => {
    const onMove = renderList(true);
    act(() => fireEvent.click(container.querySelector('button[aria-label="Move Alpha down"]')!));
    expect(onMove).toHaveBeenCalledWith(0, 1);
  });

  it('clicking Move up calls onMove(i, i-1)', () => {
    const onMove = renderList(true);
    act(() => fireEvent.click(container.querySelector('button[aria-label="Move Gamma up"]')!));
    expect(onMove).toHaveBeenCalledWith(2, 1);
  });

  it('remove calls onRemove with the index and is disabled when canRemove is false', () => {
    const onRemove = vi.fn();
    renderList(true, vi.fn(), { onRemove, canRemove: (_item, index) => index !== 0 });
    const btn = (name: string) =>
      container.querySelector(`button[aria-label="${name}"]`) as HTMLButtonElement;
    expect(btn('Remove Alpha').disabled).toBe(true);
    act(() => fireEvent.click(btn('Remove Beta')));
    expect(onRemove).toHaveBeenCalledWith(1);
  });

  it('Add button calls onAdd', () => {
    const onAdd = vi.fn();
    renderList(true, vi.fn(), { onAdd });
    act(() => fireEvent.click(container.querySelector('.reorderable-list__add')!));
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it('dropping below the last row moves the item to the end', () => {
    const onMove = renderList(true);
    const handles = container.querySelectorAll('.reorderable-list__handle');
    const rows = container.querySelectorAll('.reorderable-list__row');
    const dataTransfer = dataTransferStub();
    rows[2].getBoundingClientRect = () => ({ top: 10, height: 20 }) as DOMRect;
    fireEvent.dragStart(handles[0], { dataTransfer });
    fireEvent(rows[2], dragEventAt('dragover', 100, dataTransfer));
    fireEvent(rows[2], dragEventAt('drop', 100, dataTransfer));
    expect(onMove).toHaveBeenCalledWith(0, 2);
  });

  it('the hovered row shows the insertion indicator during dragover', () => {
    renderList(true);
    const handles = container.querySelectorAll('.reorderable-list__handle');
    const rows = container.querySelectorAll('.reorderable-list__row');
    const dataTransfer = dataTransferStub();
    rows[1].getBoundingClientRect = () => ({ top: 10, height: 20 }) as DOMRect;
    fireEvent.dragStart(handles[0], { dataTransfer });
    fireEvent(rows[1], dragEventAt('dragover', 0, dataTransfer));
    expect(rows[1].classList.contains('reorderable-list__row--drop-before')).toBe(true);
    expect(rows[0].className).toBe('reorderable-list__row');
  });
});
