// @vitest-environment happy-dom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { installPseudoLocale } from '../../../../shared/i18n/__tests__/pseudo-locale';
import { untranslatedText } from '../../../i18n/__tests__/untranslated-text';
import { i18n } from '../../../i18n';
import { DirectoryPicker } from '../directory-picker';
import App from '../../../app';

vi.mock('../../../hooks/useCampaigns', () => ({
  useCampaigns: () => ({ isLoading: true }),
}));

let root: Root | undefined;
let container: HTMLElement | undefined;

// App's relationship library hook subscribes and loads even while the splash shows.
const fsApiStub = {
  getRelationshipTracks: vi.fn().mockResolvedValue({}),
  onRelationshipLibraryChanged: vi.fn().mockReturnValue(() => {}),
  onEntityDelta: vi.fn().mockReturnValue(() => {}),
};

function mount(element: React.ReactElement) {
  Object.defineProperty(window, 'fsApi', { value: fsApiStub, configurable: true, writable: true });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root!.render(element));
}

afterEach(async () => {
  act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
  await i18n.changeLanguage('en');
});

describe('setup screens', () => {
  it('Every visible string on the directory picker and loading splash is translated', async () => {
    mount(
      <>
        <DirectoryPicker onSelect={() => {}} />
        <App />
      </>,
    );
    let restore: () => Promise<void> = async () => {};
    await act(async () => {
      restore = await installPseudoLocale();
    });

    expect(untranslatedText(document.body)).toEqual([]);
    expect(container!.textContent).toContain('⟦Loading workspace...⟧');
    await act(restore);
  });
});
