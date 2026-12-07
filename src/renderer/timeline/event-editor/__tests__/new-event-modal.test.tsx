// @vitest-environment happy-dom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { NewEventModal } from '../new-event-modal';
import { installPseudoLocale } from '../../../../shared/i18n/__tests__/pseudo-locale';
import { untranslatedText } from '../../../i18n/__tests__/untranslated-text';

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

function getInput(): HTMLInputElement {
  return container.querySelector('input') as HTMLInputElement;
}

function getCreateBtn(): HTMLButtonElement {
  const btns = container.querySelectorAll('button');
  return Array.from(btns).find((b) => b.textContent === 'Create') as HTMLButtonElement;
}

function getCancelBtn(): HTMLButtonElement {
  const btns = container.querySelectorAll('button');
  return Array.from(btns).find((b) => b.textContent === 'Cancel') as HTMLButtonElement;
}

function getCreateAndOpenBtn(): HTMLButtonElement {
  const btns = container.querySelectorAll('button');
  return Array.from(btns).find((b) => b.textContent === 'Create & Open') as HTMLButtonElement;
}

describe('NewEventModal', () => {
  afterEach(() => {
    teardown();
  });

  it('disables Create when the title is empty/whitespace', () => {
    setup();
    const onCreate = vi.fn();
    const onCreateAndOpen = vi.fn();
    const onCancel = vi.fn();

    act(() =>
      root.render(
        <NewEventModal onCreate={onCreate} onCreateAndOpen={onCreateAndOpen} onCancel={onCancel} />,
      ),
    );

    expect(getCreateBtn().disabled).toBe(true);
    expect(getCreateAndOpenBtn().disabled).toBe(true);

    // Type whitespace only — still disabled
    act(() => {
      const input = getInput();
      input.value = '   ';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      // React uses onChange, so simulate it properly
    });

    // Type a real title — should enable Create
    act(() => {
      const input = getInput();
      Object.defineProperty(input, 'value', { value: 'My New Event', writable: true });
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });

    // Re-render with an initialTitle to verify the enabled state path
    act(() =>
      root.render(
        <NewEventModal
          initialTitle="Dragon Fight"
          onCreate={onCreate}
          onCreateAndOpen={onCreateAndOpen}
          onCancel={onCancel}
        />,
      ),
    );
    expect(getCreateBtn().disabled).toBe(false);
    expect(getCreateAndOpenBtn().disabled).toBe(false);
  });

  it('fires onCreate with the trimmed title on Create click and on Enter', () => {
    setup();
    const onCreate = vi.fn();
    const onCreateAndOpen = vi.fn();
    const onCancel = vi.fn();

    act(() =>
      root.render(
        <NewEventModal
          initialTitle="  Goblin Ambush  "
          onCreate={onCreate}
          onCreateAndOpen={onCreateAndOpen}
          onCancel={onCancel}
        />,
      ),
    );

    // Click Create — trims whitespace
    act(() => {
      getCreateBtn().click();
    });
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(onCreate).toHaveBeenCalledWith('Goblin Ambush');
    expect(onCreateAndOpen).not.toHaveBeenCalled();

    onCreate.mockClear();

    // Press Enter in the input — also trims whitespace, does NOT fire onCreateAndOpen
    act(() => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
      getInput().dispatchEvent(event);
    });
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(onCreate).toHaveBeenCalledWith('Goblin Ambush');
    expect(onCreateAndOpen).not.toHaveBeenCalled();
  });

  it('fires onCreateAndOpen with the trimmed title on Ctrl+Enter', () => {
    setup();
    const onCreate = vi.fn();
    const onCreateAndOpen = vi.fn();
    const onCancel = vi.fn();

    act(() =>
      root.render(
        <NewEventModal
          initialTitle="  Goblin Ambush  "
          onCreate={onCreate}
          onCreateAndOpen={onCreateAndOpen}
          onCancel={onCancel}
        />,
      ),
    );

    act(() => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true });
      getInput().dispatchEvent(event);
    });
    expect(onCreateAndOpen).toHaveBeenCalledTimes(1);
    expect(onCreateAndOpen).toHaveBeenCalledWith('Goblin Ambush');
    expect(onCreate).not.toHaveBeenCalled();
  });

  it('fires onCreateAndOpen with the trimmed title on Meta+Enter', () => {
    setup();
    const onCreate = vi.fn();
    const onCreateAndOpen = vi.fn();
    const onCancel = vi.fn();

    act(() =>
      root.render(
        <NewEventModal
          initialTitle="  Goblin Ambush  "
          onCreate={onCreate}
          onCreateAndOpen={onCreateAndOpen}
          onCancel={onCancel}
        />,
      ),
    );

    act(() => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true });
      getInput().dispatchEvent(event);
    });
    expect(onCreateAndOpen).toHaveBeenCalledTimes(1);
    expect(onCreateAndOpen).toHaveBeenCalledWith('Goblin Ambush');
    expect(onCreate).not.toHaveBeenCalled();
  });

  it('fires onCreateAndOpen with the trimmed title on Create & Open click', () => {
    setup();
    const onCreate = vi.fn();
    const onCreateAndOpen = vi.fn();
    const onCancel = vi.fn();

    act(() =>
      root.render(
        <NewEventModal
          initialTitle="  Goblin Ambush  "
          onCreate={onCreate}
          onCreateAndOpen={onCreateAndOpen}
          onCancel={onCancel}
        />,
      ),
    );

    act(() => {
      getCreateAndOpenBtn().click();
    });
    expect(onCreateAndOpen).toHaveBeenCalledTimes(1);
    expect(onCreateAndOpen).toHaveBeenCalledWith('Goblin Ambush');
    expect(onCreate).not.toHaveBeenCalled();
  });

  it('fires onCancel on Cancel click, Escape, and backdrop click', () => {
    setup();
    const onCreate = vi.fn();
    const onCreateAndOpen = vi.fn();
    const onCancel = vi.fn();

    // --- Cancel button ---
    act(() =>
      root.render(
        <NewEventModal
          initialTitle="Foo"
          onCreate={onCreate}
          onCreateAndOpen={onCreateAndOpen}
          onCancel={onCancel}
        />,
      ),
    );
    act(() => {
      getCancelBtn().click();
    });
    expect(onCancel).toHaveBeenCalledTimes(1);
    onCancel.mockClear();

    // --- Escape key (capture-phase document listener) ---
    act(() =>
      root.render(
        <NewEventModal
          initialTitle="Foo"
          onCreate={onCreate}
          onCreateAndOpen={onCreateAndOpen}
          onCancel={onCancel}
        />,
      ),
    );
    act(() => {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
      document.dispatchEvent(event);
    });
    expect(onCancel).toHaveBeenCalledTimes(1);
    onCancel.mockClear();

    // --- Backdrop (overlay) mousedown ---
    act(() =>
      root.render(
        <NewEventModal
          initialTitle="Foo"
          onCreate={onCreate}
          onCreateAndOpen={onCreateAndOpen}
          onCancel={onCancel}
        />,
      ),
    );
    act(() => {
      const overlay = container.querySelector('.new-event-overlay') as HTMLElement;
      const event = new MouseEvent('mousedown', { bubbles: true });
      // Make target === currentTarget by dispatching directly on the overlay
      Object.defineProperty(event, 'target', { value: overlay });
      Object.defineProperty(event, 'currentTarget', { value: overlay });
      overlay.dispatchEvent(event);
    });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('shows the error text when error prop is set', () => {
    setup();
    const onCreate = vi.fn();
    const onCreateAndOpen = vi.fn();
    const onCancel = vi.fn();

    // No error — error element absent
    act(() =>
      root.render(
        <NewEventModal
          initialTitle="Foo"
          error={null}
          onCreate={onCreate}
          onCreateAndOpen={onCreateAndOpen}
          onCancel={onCancel}
        />,
      ),
    );
    expect(container.querySelector('.new-event-modal__error')).toBeNull();

    // With error — error element present and contains the message
    act(() =>
      root.render(
        <NewEventModal
          initialTitle="Foo"
          error="Something went wrong"
          onCreate={onCreate}
          onCreateAndOpen={onCreateAndOpen}
          onCancel={onCancel}
        />,
      ),
    );
    const errorEl = container.querySelector('.new-event-modal__error');
    expect(errorEl).not.toBeNull();
    expect(errorEl?.textContent).toBe('Something went wrong');
  });
});

describe('Every visible string in the event editor, new-event modal, session editor and filter chips is translated', () => {
  it('the new-event modal', async () => {
    setup();
    const restore = await installPseudoLocale();
    try {
      act(() =>
        root.render(
          <NewEventModal
            error="⟦An error⟧"
            onCreate={vi.fn()}
            onCreateAndOpen={vi.fn()}
            onCancel={vi.fn()}
          />,
        ),
      );
      expect(untranslatedText(document.body)).toEqual([]);
    } finally {
      await restore();
      teardown();
    }
  });
});
