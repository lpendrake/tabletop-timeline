// @vitest-environment happy-dom
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { describe, it, expect, afterEach, vi, beforeEach } from 'vitest';
import type { Root } from 'react-dom/client';
import { createRootWithConfirm } from '../../../shared/confirm-dialog/__tests__/create-root-with-confirm';
import { act } from 'react';
import { useConfirm } from '../../../shared/confirm-dialog/confirm-provider';
import { isDialogOpen } from '../../../shared/dialog-presence';
import { fireEvent, within } from '@testing-library/react';
import { RelationshipLibraryProvider } from '../../../relationships/library-context';
import { CampaignSettingsModal } from '../campaign-settings-modal';
import type { Campaign } from '../../../../types/global';

// happy-dom has no scrollIntoView — stub it globally
Element.prototype.scrollIntoView = vi.fn();

let container: HTMLDivElement;
let root: Root;

function setup() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRootWithConfirm(container);
}

function teardown() {
  act(() => root.unmount());
  container.remove();
}

const mockCampaigns: Campaign[] = [
  {
    id: 'c1',
    name: 'Alpha Campaign',
    description: '',
    folderName: 'alpha',
    path: '/campaigns/alpha',
  },
  { id: 'c2', name: 'Beta Campaign', description: '', folderName: 'beta', path: '/campaigns/beta' },
];

const mockActiveCampaign = mockCampaigns[0];
const mockRootDir = '/root';

const defaultProps = {
  campaignName: 'Test Campaign',
  onClose: vi.fn(),
  campaigns: mockCampaigns,
  activeCampaign: mockActiveCampaign,
  rootDir: mockRootDir,
};

function setupFsApiMocks() {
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
}

describe('CampaignSettingsModal', () => {
  beforeEach(() => {
    defaultProps.onClose = vi.fn();
    setupFsApiMocks();
  });

  afterEach(() => {
    teardown();
  });

  it('renders all six sidebar section headers', () => {
    setup();
    act(() => root.render(<CampaignSettingsModal {...defaultProps} />));
    const sidebar = container.querySelector('nav[aria-label="Settings sections"]');
    expect(sidebar).not.toBeNull();
    const buttons = sidebar!.querySelectorAll('button');
    const labels = Array.from(buttons).map((b) => b.textContent?.trim());
    expect(labels).toContain('General');
    expect(labels).toContain('Timeline');
    expect(labels).toContain('Theme');
    expect(labels).toContain('Templates');
    expect(labels).toContain('Relationship tracks');
    expect(labels).toContain('Keybindings');
  });

  it('renders the campaign name in the header', () => {
    setup();
    act(() =>
      root.render(
        <CampaignSettingsModal
          campaignName="My Cool Campaign"
          onClose={vi.fn()}
          campaigns={mockCampaigns}
          activeCampaign={mockActiveCampaign}
          rootDir={mockRootDir}
        />,
      ),
    );
    expect(container.textContent).toContain('My Cool Campaign');
  });

  it('pressing Escape calls onClose', () => {
    setup();
    const onClose = vi.fn();
    act(() =>
      root.render(
        <CampaignSettingsModal
          campaignName="Test"
          onClose={onClose}
          campaigns={mockCampaigns}
          activeCampaign={mockActiveCampaign}
          rootDir={mockRootDir}
        />,
      ),
    );
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('Escape in a confirm dialog over settings closes only the dialog', async () => {
    setup();
    const onClose = vi.fn();
    function Opener() {
      const { confirm } = useConfirm();
      return (
        <button id="open-confirm" onClick={() => void confirm({ message: 'Sure?' })}>
          open
        </button>
      );
    }
    act(() =>
      root.render(
        <>
          <CampaignSettingsModal {...defaultProps} onClose={onClose} />
          <Opener />
        </>,
      ),
    );
    await act(async () => {
      (container.querySelector('#open-confirm') as HTMLButtonElement).click();
    });
    expect(isDialogOpen()).toBe(true);
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(isDialogOpen()).toBe(false);
  });

  it('clicking the backdrop calls onClose; clicking inside the panel does NOT', () => {
    setup();
    const onClose = vi.fn();
    act(() =>
      root.render(
        <CampaignSettingsModal
          campaignName="Test"
          onClose={onClose}
          campaigns={mockCampaigns}
          activeCampaign={mockActiveCampaign}
          rootDir={mockRootDir}
        />,
      ),
    );

    // Click on the overlay element itself (backdrop)
    const overlay = container.querySelector('.campaign-settings-overlay') as HTMLElement;
    act(() => {
      overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onClose).toHaveBeenCalledOnce();

    onClose.mockClear();

    // Click inside the panel — should NOT call onClose
    const modal = container.querySelector('.campaign-settings-modal') as HTMLElement;
    act(() => {
      modal.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('clicking the footer Close button calls onClose', () => {
    // The Close button portals into #footer-slot-settings which only exists when
    // the real Footer is mounted. Create and tear down the target div in isolation.
    const slotDiv = document.createElement('div');
    slotDiv.id = 'footer-slot-settings';
    document.body.appendChild(slotDiv);

    setup();
    const onCloseFn = vi.fn();
    act(() =>
      root.render(
        <CampaignSettingsModal
          campaignName="Test"
          onClose={onCloseFn}
          campaigns={mockCampaigns}
          activeCampaign={mockActiveCampaign}
          rootDir={mockRootDir}
        />,
      ),
    );

    const closeBtn = document
      .getElementById('footer-slot-settings')!
      .querySelector('button') as HTMLButtonElement;
    act(() => {
      closeBtn.click();
    });
    expect(onCloseFn).toHaveBeenCalledOnce();

    slotDiv.remove();
  });

  it('clicking a sidebar header calls scrollIntoView on the matching section', () => {
    setup();
    act(() => root.render(<CampaignSettingsModal {...defaultProps} />));

    const scrollSpy = Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>;
    scrollSpy.mockClear();

    // Find the "Templates" sidebar button and click it
    const sidebar = container.querySelector('nav[aria-label="Settings sections"]')!;
    const templatesBtn = Array.from(sidebar.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Templates',
    ) as HTMLButtonElement;

    act(() => {
      templatesBtn.click();
    });

    expect(scrollSpy).toHaveBeenCalledOnce();
    expect(scrollSpy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
  });

  it('Templates section renders dummy template titles; clicking the first reveals the markdown editor', () => {
    setup();
    act(() => root.render(<CampaignSettingsModal {...defaultProps} />));

    const templatesSection = container.querySelector('#templates')!;
    expect(templatesSection).not.toBeNull();

    // All three template titles should appear as accordion headers
    const accordionHeaders = templatesSection.querySelectorAll('.accordion__header');
    expect(accordionHeaders.length).toBeGreaterThanOrEqual(3);

    // No editor mounted yet
    expect(templatesSection.querySelector('.markdown-editor-container')).toBeNull();

    // Click the first accordion header
    const firstHeader = accordionHeaders[0] as HTMLButtonElement;
    act(() => {
      firstHeader.click();
    });

    // The markdown editor container should now be in the DOM
    expect(templatesSection.querySelector('.markdown-editor-container')).not.toBeNull();
  });

  it('Theme section renders the default theme picker and a row for every campaign', async () => {
    setup();
    await act(async () => {
      root.render(<CampaignSettingsModal {...defaultProps} />);
    });

    const themeSection = container.querySelector('#theme')!;
    expect(themeSection).not.toBeNull();

    // The default theme select should be present
    const defaultSelect = themeSection.querySelector('#theme-default-select');
    expect(defaultSelect).not.toBeNull();

    // There should be no "Specify campaign theme" add button
    const addBtn = Array.from(themeSection.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Specify campaign theme'),
    );
    expect(addBtn).toBeUndefined();

    // Every campaign gets a row
    const rows = themeSection.querySelectorAll('.theme-override-row');
    expect(rows).toHaveLength(mockCampaigns.length);

    // Each row shows the campaign name
    const rowText = Array.from(rows).map((r) => r.textContent ?? '');
    expect(rowText.some((t) => t.includes('Alpha Campaign'))).toBe(true);
    expect(rowText.some((t) => t.includes('Beta Campaign'))).toBe(true);
  });

  it('each campaign row theme select offers a "Use Default" option', async () => {
    setup();
    await act(async () => {
      root.render(<CampaignSettingsModal {...defaultProps} />);
    });

    const themeSection = container.querySelector('#theme')!;
    const rows = themeSection.querySelectorAll('.theme-override-row');
    expect(rows.length).toBeGreaterThan(0);

    for (const row of Array.from(rows)) {
      const select = row.querySelector('select') as HTMLSelectElement;
      const options = Array.from(select.options).map((o) => o.text);
      expect(options).toContain('Use Default');
    }
  });

  it('selecting a real theme in an override row calls setCampaignTheme with the theme id', async () => {
    setup();
    await act(async () => {
      root.render(<CampaignSettingsModal {...defaultProps} />);
    });

    const themeSection = container.querySelector('#theme')!;
    // First row corresponds to the first campaign (Alpha)
    const firstRow = themeSection.querySelector('.theme-override-row')!;
    const select = firstRow.querySelector('select') as HTMLSelectElement;

    await act(async () => {
      select.value = 'lightfinder';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(window.fsApi.setCampaignTheme).toHaveBeenCalledWith(
      mockActiveCampaign.path,
      'lightfinder',
    );
  });

  it('selecting "Use Default" in an override row calls setCampaignTheme with null', async () => {
    // Start with an override already set for the active campaign
    Object.defineProperty(window, 'fsApi', {
      configurable: true,
      value: {
        getWorkspaceDefaultTheme: vi.fn().mockResolvedValue('dark-pathfinder'),
        setWorkspaceDefaultTheme: vi.fn().mockResolvedValue(undefined),
        getCampaignTheme: vi.fn().mockResolvedValue(null),
        setCampaignTheme: vi.fn().mockResolvedValue(undefined),
        getCampaignThemeOverrides: vi.fn().mockResolvedValue({ '/campaigns/alpha': 'lightfinder' }),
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

    setup();
    await act(async () => {
      root.render(<CampaignSettingsModal {...defaultProps} />);
    });

    const themeSection = container.querySelector('#theme')!;
    const firstRow = themeSection.querySelector('.theme-override-row')!;
    const select = firstRow.querySelector('select') as HTMLSelectElement;

    await act(async () => {
      select.value = '';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(window.fsApi.setCampaignTheme).toHaveBeenCalledWith(mockActiveCampaign.path, null);
  });

  it('General section offers Timeline and Notes as default view options; selecting Notes persists it', async () => {
    setup();
    await act(async () => {
      root.render(<CampaignSettingsModal {...defaultProps} />);
    });

    const generalSection = container.querySelector('#general')!;
    expect(generalSection).not.toBeNull();

    const select = generalSection.querySelector('#general-default-view') as HTMLSelectElement;
    expect(select).not.toBeNull();
    const options = Array.from(select.options).map((o) => o.text);
    expect(options).toContain('Timeline');
    expect(options).toContain('Notes');

    await act(async () => {
      select.value = 'notes';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(window.fsApi.setCampaignDefaultView).toHaveBeenCalledWith(
      mockActiveCampaign.path,
      'notes',
    );
  });

  it('closing settings with unsaved track changes asks to discard', async () => {
    setup();
    const onClose = vi.fn();
    const library = {
      custom: [
        {
          id: 'cn01',
          name: 'Favour',
          kind: 'numeric' as const,
          min: null,
          max: null,
          initial: 0,
          step: 1,
          showValue: true,
          actions: [
            {
              key: 'change',
              label: 'Change',
              kind: 'adjust' as const,
              template: '{holder} changes by {amount} with {observer} — {reason}',
            },
          ],
        },
      ],
      optionAdditions: {},
      deleted: [],
    };
    await act(async () => {
      root.render(
        <RelationshipLibraryProvider value={library}>
          <CampaignSettingsModal {...defaultProps} onClose={onClose} />
        </RelationshipLibraryProvider>,
      );
    });
    const ui = within(container);
    await act(async () => {
      fireEvent.click(ui.getByRole('button', { name: 'Edit Favour' }));
    });
    await act(async () => {
      fireEvent.change(ui.getByLabelText('Name'), { target: { value: 'Boon' } });
    });

    await act(async () => {
      fireEvent.click(ui.getByRole('button', { name: 'Close' }));
    });
    expect(onClose).not.toHaveBeenCalled();
    const dialog = within(document.querySelector('[role="dialog"]') as HTMLElement);
    expect(dialog.getByText('Discard unsaved changes?')).toBeTruthy();

    await act(async () => {
      fireEvent.click(dialog.getByRole('button', { name: 'Discard' }));
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  describe('track kinds help', () => {
    async function openHelp(onClose = vi.fn()) {
      setup();
      await act(async () => {
        root.render(<CampaignSettingsModal {...defaultProps} onClose={onClose} />);
      });
      await act(async () => {
        fireEvent.click(within(container).getByRole('button', { name: 'About track kinds' }));
      });
      return within(within(document.body).getByRole('dialog', { name: 'Track kinds' }));
    }

    it('the ? button sits beside the heading, not in its name', async () => {
      await openHelp();
      // A string name matches the whole accessible name.
      expect(within(container).getByRole('heading', { name: 'Relationship tracks' })).toBeTruthy();
    });

    it('the ? button opens the dialog on the Numeric tab', async () => {
      const dialog = await openHelp();
      expect(dialog.getByRole('tab', { name: 'Numeric' }).getAttribute('aria-selected')).toBe(
        'true',
      );
      expect(dialog.getByRole('tabpanel').textContent).toContain('like reputation points');
      expect(dialog.getByText(/\/ menu › Relationships/)).toBeTruthy();
    });

    it('switching tabs shows each kind’s text', async () => {
      const dialog = await openHelp();
      await act(async () => {
        fireEvent.click(dialog.getByRole('tab', { name: 'Ordinal' }));
      });
      expect(dialog.getByRole('tab', { name: 'Ordinal' }).getAttribute('aria-selected')).toBe(
        'true',
      );
      expect(dialog.getByRole('tabpanel').textContent).toContain('A ladder of named steps');

      await act(async () => {
        fireEvent.keyDown(dialog.getByRole('tab', { name: 'Ordinal' }), { key: 'ArrowRight' });
      });
      expect(dialog.getByRole('tab', { name: 'Tags' }).getAttribute('aria-selected')).toBe('true');
      expect(dialog.getByRole('tabpanel').textContent).toContain('Notes can only Add');

      await act(async () => {
        fireEvent.keyDown(dialog.getByRole('tab', { name: 'Tags' }), { key: 'ArrowRight' });
      });
      expect(dialog.getByRole('tabpanel').textContent).toContain('like reputation points');
    });

    it('Escape closes only the help dialog', async () => {
      const onClose = vi.fn();
      await openHelp(onClose);
      expect(isDialogOpen()).toBe(true);
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      expect(within(document.body).queryByRole('dialog')).toBeNull();
      expect(isDialogOpen()).toBe(false);
      expect(onClose).not.toHaveBeenCalled();
    });
  });
});
