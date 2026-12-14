// @vitest-environment happy-dom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { fireEvent } from '@testing-library/react';

vi.mock('../default-view-settings-data', () => ({
  defaultViewSettingsData: {
    getCampaignDefaultView: () => Promise.resolve(null),
    setCampaignDefaultView: vi.fn(),
  },
}));

import { GeneralSection } from '../general-section';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('GeneralSection', () => {
  it('has no default holder row: relationship defaults live in Relationship tracks', async () => {
    act(() => {
      root.render(
        <GeneralSection activeCampaign={{ id: 'c1', name: 'C', path: '/camp' } as never} />,
      );
    });
    await flush();

    expect(container.textContent).not.toMatch(/holder/i);
    expect(container.querySelectorAll('button')).toHaveLength(0);
  });

  it('Relationships is selectable as the default view', async () => {
    act(() => {
      root.render(
        <GeneralSection activeCampaign={{ id: 'c1', name: 'C', path: '/camp' } as never} />,
      );
    });
    await flush();

    const select = container.querySelector('#general-default-view') as HTMLSelectElement;
    expect(select).not.toBeNull();
    const optionValues = Array.from(select.options).map((o) => o.value);
    expect(optionValues).toContain('relationships');

    fireEvent.change(select, { target: { value: 'relationships' } });
    await flush();
    expect(select.value).toBe('relationships');
  });
});
