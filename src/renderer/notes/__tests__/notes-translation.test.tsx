// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { createRootWithConfirm } from '../../shared/confirm-dialog/__tests__/create-root-with-confirm';
import { installPseudoLocale } from '../../../shared/i18n/__tests__/pseudo-locale';
import { i18n } from '../../i18n';
import { untranslatedText } from '../../i18n/__tests__/untranslated-text';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../data', () => ({
  notesData: {
    readNote: vi.fn(async () => '---\nid: bob1\ntitle: Bob\n---\n# Bob\n\nA friendly innkeeper.\n'),
    saveNote: vi.fn(async () => true),
    ensureNoteDirectories: vi.fn(async () => undefined),
    listFolder: vi.fn(async (dir: string) =>
      dir.endsWith('/notes')
        ? [{ name: 'npcs', isDirectory: true }]
        : [{ name: 'bob.md', isDirectory: false }],
    ),
    getEntityIndex: vi.fn(async () => [
      { id: 'bob1', path: 'notes/npcs/bob.md', title: 'Bob', type: 'note' },
    ]),
    mkdir: vi.fn(async () => undefined),
    deleteNote: vi.fn(async () => undefined),
    renameNote: vi.fn(async () => undefined),
  },
}));
vi.mock('../../relationships/hooks/use-relationship-editor-config', () => ({
  useRelationshipEditorConfig: () => ({ liveExtensions: undefined, contextMenu: undefined }),
}));
// The toolbar belongs to the shared editor; only the footer buttons this view adds are rendered.
vi.mock('../../shared/markdown-editor', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../shared/markdown-editor')>()),
  FormatToolbar: ({ footerSlot }: { footerSlot?: React.ReactNode }) => <>{footerSlot}</>,
}));

import { NotesApp } from '../notes';
import { showNewNoteDialog } from '../show-new-note-dialog';

let root: Root | undefined;
let container: HTMLElement | undefined;
let restore: (() => Promise<void>) | undefined;

async function flush() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

async function mountNotes() {
  localStorage.setItem('c1:notes:tabs', JSON.stringify([{ folder: 'npcs', path: 'bob.md' }]));
  localStorage.setItem(
    'c1:notes:active-tab',
    JSON.stringify({ folder: 'npcs', path: 'bob.md', fileKind: 'note' }),
  );
  (window as unknown as { fsApi: unknown }).fsApi = {
    onEntityDelta: () => () => {},
    getCampaignOpenNoteFolders: async () => ['npcs'],
    setCampaignOpenNoteFolders: async () => undefined,
  };
  const footer = document.createElement('div');
  footer.id = 'footer-slot-center';
  document.body.appendChild(footer);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRootWithConfirm(container);
  await act(async () => {
    root!.render(<NotesApp campaignId="c1" campaignPath="/campaign" />);
  });
  await flush();
  await flush();
}

function click(el: Element) {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

function rightClick(el: Element) {
  act(() => {
    el.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }),
    );
  });
}

function typeInto(input: HTMLInputElement, value: string) {
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function pressEnter(el: Element) {
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
}

function fileRow() {
  return document.querySelector('.file-row')!;
}

function folderRow() {
  return document.querySelector('.folder-row')!;
}

function menuLabels() {
  return Array.from(document.querySelectorAll('[role="menuitem"]')).map((el) => el.textContent);
}

describe('notes view translation', () => {
  beforeEach(async () => {
    restore = await installPseudoLocale();
  });

  afterEach(async () => {
    act(() => root?.unmount());
    container?.remove();
    document.getElementById('footer-slot-center')?.remove();
    document.body.innerHTML = '';
    root = undefined;
    container = undefined;
    localStorage.clear();
    await restore?.();
    await i18n.changeLanguage('en');
  });

  it('Every visible string in the notes view, folder sidebar, new-note dialog and note context menu is translated', async () => {
    await mountNotes();
    const allow = ['npcs', 'Bob', 'bob.md', 'bob', 'npcs/', 'Bob.md', /^1$/];
    const skip = ['.cm-content'];

    // The sidebar with its open folder, the tabs, the breadcrumb and the footer buttons.
    expect(document.querySelector('[data-testid="notes-view"]')).not.toBeNull();
    expect(untranslatedText(document.body, { allow, skip })).toEqual([]);

    expect(document.querySelector('.breadcrumbs')?.textContent).toContain('⟦saved⟧');
    expect(document.querySelector('.editor-surface')).not.toBeNull();

    // The sidebar in each of its input states.
    click(document.querySelector('.new-folder-btn')!);
    expect(document.querySelector('.new-folder-input')).not.toBeNull();
    expect(untranslatedText(document.body, { allow, skip })).toEqual([]);

    // The context menus of a folder and of a note.
    rightClick(folderRow());
    expect(menuLabels()).toEqual(['⟦New Note⟧', '⟦New Folder⟧', '⟦Rename⟧', '⟦Delete Folder⟧']);
    expect(untranslatedText(document.body, { allow, skip })).toEqual([]);
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    rightClick(fileRow());
    expect(menuLabels()).toContain('⟦Copy Link⟧');
    expect(untranslatedText(document.body, { allow, skip })).toEqual([]);

    // The confirmation raised by deleting a note.
    const deleteItem = Array.from(document.querySelectorAll('[role="menuitem"]')).find(
      (el) => el.textContent === '⟦Delete⟧',
    )!;
    click(deleteItem);
    expect(document.querySelector('.confirm-panel')).not.toBeNull();
    expect(untranslatedText(document.body, { allow, skip })).toEqual([]);
    click(document.querySelector('.confirm-actions button')!);

    // The new-note dialog: empty-title error, name conflict and failure.
    const create = vi
      .fn()
      .mockResolvedValueOnce({
        status: 'exists',
        existing: { path: 'npcs/bob.md', id: 'bob1', title: 'Bob' },
      })
      .mockRejectedValueOnce(new Error('disk on fire'));
    void showNewNoteDialog({ initialTitle: '', folders: ['npcs'], initialFolder: 'npcs', create });
    await flush();
    const title = document.querySelector('#new-note-title-input') as HTMLInputElement;
    expect(title).not.toBeNull();
    pressEnter(title);
    expect(document.querySelector('.new-note-error')?.textContent).toBe(
      '⟦Title must contain letters or numbers⟧',
    );
    expect(untranslatedText(document.body, { allow, skip })).toEqual([]);

    typeInto(title, 'Bob');
    pressEnter(title);
    await flush();
    expect(document.querySelector('.new-note-conflict-text')?.textContent).toBe(
      '⟦A note called "Bob" already exists in npcs:⟧',
    );
    expect(untranslatedText(document.body, { allow, skip })).toEqual([]);

    typeInto(title, 'Bobby');
    pressEnter(title);
    await flush();
    expect(document.querySelector('.new-note-error')?.textContent).toBe('disk on fire');
    expect(untranslatedText(document.body, { allow: [...allow, 'disk on fire'], skip })).toEqual(
      [],
    );
  });

  it('Notes toasts and confirmations are translated', async () => {
    await mountNotes();

    // A toast: creating a folder whose name is taken.
    click(document.querySelector('.new-folder-btn')!);
    const input = document.querySelector('.new-folder-input') as HTMLInputElement;
    typeInto(input, 'npcs');
    pressEnter(input);
    await flush();
    expect(document.querySelector('.notes-toast')?.textContent).toBe(
      '⟦Folder "npcs" already exists⟧',
    );

    // A confirmation: deleting a note.
    rightClick(fileRow());
    const deleteItem = Array.from(document.querySelectorAll('[role="menuitem"]')).find(
      (el) => el.textContent === '⟦Delete⟧',
    )!;
    click(deleteItem);
    expect(document.querySelector('.confirm-title')?.textContent).toBe('⟦Delete note?⟧');
    expect(document.querySelector('.confirm-msg')?.textContent).toBe(
      '⟦"bob.md" will be moved to the trash.⟧',
    );
    const buttons = Array.from(document.querySelectorAll('.confirm-actions button')).map(
      (el) => el.textContent,
    );
    expect(buttons).toEqual(['⟦Cancel⟧', '⟦Delete⟧']);

    // The delete's own toast.
    click(document.querySelector('.confirm-actions .is-danger')!);
    await flush();
    const toasts = Array.from(document.querySelectorAll('.notes-toast')).map(
      (el) => el.textContent,
    );
    expect(toasts).toContain('⟦Deleted npcs/bob.md⟧');
  });
});
