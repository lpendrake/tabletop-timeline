import { useCallback, useEffect, useRef, useState } from 'react';
import { SETTINGS_SECTIONS } from './domain/settings-sections';
import { DUMMY_TEMPLATES } from './domain/dummy-templates';
import { SettingRow } from './controls/setting-row';
import { Toggle } from './controls/toggle';
import { SelectField } from './controls/select-field';
import { SliderField } from './controls/slider-field';
import { TextField } from './controls/text-field';
import { FilePickerField } from './controls/file-picker-field';
import { Accordion } from './controls/accordion';
import { MarkdownEditor } from '../../shared/markdown-editor';
import { FooterPortal } from '../../components/footer-portal';
import { FooterButton } from '../../components/footer-button';
import { ThemeSection } from './theme-section';
import { GeneralSection } from './general-section';
import { RelationshipTracksSection } from './relationship-tracks-section';
import { TrackKindHelp } from './components/track-kind-help/track-kind-help';
import { confirmDiscard } from './track-settings-actions';
import { useConfirm } from '../../shared/confirm-dialog/confirm-provider';
import { isDialogOpen } from '../../shared/dialog-presence';
import { useTranslation } from '../../i18n';
import type { Campaign } from '../../../types/global';
import './campaign-settings-modal.css';

export interface CampaignSettingsModalProps {
  campaignName: string;
  onClose: () => void;
  campaigns: Campaign[];
  activeCampaign: Campaign;
  rootDir: string;
}

export function CampaignSettingsModal({
  campaignName,
  onClose: close,
  campaigns,
  activeCampaign,
  rootDir,
}: CampaignSettingsModalProps) {
  const { t } = useTranslation();
  const { confirm } = useConfirm();
  const trackDirtyRef = useRef(false);
  const handleTrackDirtyChange = useCallback((dirty: boolean) => {
    trackDirtyRef.current = dirty;
  }, []);
  // Every way of closing goes through here, so unsaved track changes are never lost silently.
  const onClose = useCallback(() => {
    if (!trackDirtyRef.current) {
      close();
      return;
    }
    void confirmDiscard(confirm, true).then((discard) => {
      if (discard) close();
    });
  }, [confirm, close]);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [activeSection, setActiveSection] = useState<string>(SETTINGS_SECTIONS[0]);

  // --- Timeline state ---
  const [showFutureEvents, setShowFutureEvents] = useState(false);
  const [defaultCalendar, setDefaultCalendar] = useState('gregorian');
  const [defaultZoom, setDefaultZoom] = useState(50);

  // --- Templates state ---
  const [templatesFolder, setTemplatesFolder] = useState('templates');
  const [defaultTemplate, setDefaultTemplate] = useState<string | null>(null);
  const [templates, setTemplates] = useState(DUMMY_TEMPLATES);

  const updateTemplate = (id: string, content: string) => {
    setTemplates((prev) => prev.map((tpl) => (tpl.id === id ? { ...tpl, content } : tpl)));
  };

  // --- Keybindings state ---
  const [quickSearchShortcut, setQuickSearchShortcut] = useState('Ctrl+F');
  const [vimKeys, setVimKeys] = useState(false);

  // Escape closes the modal (capture phase wins over other handlers)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // A dialog shown over settings handles its own Escape.
        if (isDialogOpen()) return;
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey, { capture: true });
    return () => document.removeEventListener('keydown', onKey, { capture: true });
  }, [onClose]);

  // Track active section as user scrolls
  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;

    const handleScroll = () => {
      for (const id of [...SETTINGS_SECTIONS].reverse()) {
        const ref = sectionRefs.current[id];
        if (ref && ref.getBoundingClientRect().top <= el.getBoundingClientRect().top + 80) {
          setActiveSection(id);
          return;
        }
      }
    };

    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => el.removeEventListener('scroll', handleScroll);
  }, []);

  const handleSidebarClick = (id: string) => {
    sectionRefs.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setActiveSection(id);
  };

  return (
    <>
      <div
        className="campaign-settings-overlay"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="campaign-settings-modal" data-testid="campaign-settings-modal">
          {/* Header */}
          <div className="campaign-settings-header">
            <div className="campaign-settings-header__titles">
              <h2 className="campaign-settings-header__title">{t('settings:modal.title')}</h2>
              <p className="campaign-settings-header__subtitle">{campaignName}</p>
            </div>
            <button
              type="button"
              className="campaign-settings-close"
              aria-label={t('common:close')}
              onClick={onClose}
            >
              ×
            </button>
          </div>

          {/* Body */}
          <div className="campaign-settings-body">
            {/* Sidebar */}
            <nav className="campaign-settings-sidebar" aria-label={t('settings:modal.sectionsNav')}>
              {SETTINGS_SECTIONS.map((id) => (
                <button
                  key={id}
                  type="button"
                  className={`campaign-settings-sidebar__btn${activeSection === id ? ' campaign-settings-sidebar__btn--active' : ''}`}
                  onClick={() => handleSidebarClick(id)}
                >
                  {t(`settings:sections.${id}`)}
                </button>
              ))}
            </nav>

            {/* Content */}
            <div className="campaign-settings-content" ref={contentRef}>
              {/* General section */}
              <section
                id="general"
                className="campaign-settings-section"
                ref={(el) => {
                  sectionRefs.current['general'] = el;
                }}
              >
                <h3 className="campaign-settings-section__title">
                  {t('settings:sections.general')}
                </h3>
                <GeneralSection activeCampaign={activeCampaign} />
              </section>

              {/* Timeline section */}
              <section
                id="timeline"
                className="campaign-settings-section"
                ref={(el) => {
                  sectionRefs.current['timeline'] = el;
                }}
              >
                <h3 className="campaign-settings-section__title">
                  {t('settings:sections.timeline')}
                </h3>
                <SettingRow
                  label={t('settings:timeline.futureEvents')}
                  description={t('settings:timeline.futureEventsDescription')}
                  htmlFor="timeline-future-events"
                >
                  <Toggle
                    id="timeline-future-events"
                    checked={showFutureEvents}
                    onChange={setShowFutureEvents}
                  />
                </SettingRow>
                <SettingRow
                  label={t('settings:timeline.defaultCalendar')}
                  description={t('settings:timeline.defaultCalendarDescription')}
                  htmlFor="timeline-calendar"
                >
                  <SelectField
                    id="timeline-calendar"
                    value={defaultCalendar}
                    options={[
                      // eslint-disable-next-line no-restricted-syntax -- built-in game data
                      { value: 'gregorian', label: 'Gregorian' },
                      // eslint-disable-next-line no-restricted-syntax -- built-in game data
                      { value: 'golarian', label: 'Golarian' },
                      // eslint-disable-next-line no-restricted-syntax -- built-in game data
                      { value: 'harptos', label: 'Harptos (Faerûn)' },
                    ]}
                    onChange={setDefaultCalendar}
                  />
                </SettingRow>
                <SettingRow
                  label={t('settings:timeline.defaultZoom')}
                  description={t('settings:timeline.defaultZoomDescription')}
                  htmlFor="timeline-zoom"
                >
                  <SliderField
                    id="timeline-zoom"
                    value={defaultZoom}
                    min={0}
                    max={100}
                    step={5}
                    onChange={setDefaultZoom}
                  />
                </SettingRow>
              </section>

              {/* Theme section */}
              <section
                id="theme"
                className="campaign-settings-section"
                ref={(el) => {
                  sectionRefs.current['theme'] = el;
                }}
              >
                <h3 className="campaign-settings-section__title">{t('settings:sections.theme')}</h3>
                <ThemeSection
                  campaigns={campaigns}
                  activeCampaign={activeCampaign}
                  rootDir={rootDir}
                />
              </section>

              {/* Templates section */}
              <section
                id="templates"
                className="campaign-settings-section"
                ref={(el) => {
                  sectionRefs.current['templates'] = el;
                }}
              >
                <h3 className="campaign-settings-section__title">
                  {t('settings:sections.templates')}
                </h3>
                <SettingRow
                  label={t('settings:templates.folderName')}
                  description={t('settings:templates.folderNameDescription')}
                  htmlFor="templates-folder"
                >
                  <TextField
                    id="templates-folder"
                    value={templatesFolder}
                    onChange={setTemplatesFolder}
                    // eslint-disable-next-line no-restricted-syntax -- written to disk
                    placeholder="templates"
                  />
                </SettingRow>
                <SettingRow
                  label={t('settings:templates.defaultEventTemplate')}
                  description={t('settings:templates.defaultEventTemplateDescription')}
                  htmlFor="templates-default"
                >
                  <FilePickerField
                    id="templates-default"
                    value={defaultTemplate}
                    onChange={setDefaultTemplate}
                    buttonLabel={t('settings:templates.chooseTemplate')}
                  />
                </SettingRow>
                <h4 className="campaign-settings-templates-subheading">
                  {t('settings:templates.editTemplates')}
                </h4>
                <Accordion
                  items={templates.map((tpl) => ({ id: tpl.id, title: tpl.name }))}
                  renderBody={(id) => {
                    const tpl = templates.find((candidate) => candidate.id === id)!;
                    return (
                      <div className="campaign-settings-template-editor">
                        <MarkdownEditor
                          content={tpl.content}
                          onChange={(s) => updateTemplate(id, s)}
                        />
                      </div>
                    );
                  }}
                />
              </section>

              {/* Relationship tracks section */}
              <section
                id="relationship-tracks"
                className="campaign-settings-section"
                ref={(el) => {
                  sectionRefs.current['relationship-tracks'] = el;
                }}
              >
                <div className="campaign-settings-section__title campaign-settings-section__title-row">
                  <h3 className="campaign-settings-section__heading">
                    {t('settings:sections.relationship-tracks')}
                  </h3>
                  <TrackKindHelp />
                </div>
                <RelationshipTracksSection
                  campaignPath={activeCampaign.path}
                  onDirtyChange={handleTrackDirtyChange}
                />
              </section>

              {/* Keybindings section */}
              <section
                id="keybindings"
                className="campaign-settings-section"
                ref={(el) => {
                  sectionRefs.current['keybindings'] = el;
                }}
              >
                <h3 className="campaign-settings-section__title">
                  {t('settings:sections.keybindings')}
                </h3>
                <SettingRow
                  label={t('settings:keybindings.quickSearch')}
                  description={t('settings:keybindings.quickSearchDescription')}
                  htmlFor="keybindings-search"
                >
                  <TextField
                    id="keybindings-search"
                    value={quickSearchShortcut}
                    onChange={setQuickSearchShortcut}
                    // eslint-disable-next-line no-restricted-syntax -- not text
                    placeholder="Ctrl+F"
                  />
                </SettingRow>
                <SettingRow
                  label={t('settings:keybindings.vimKeys')}
                  description={t('settings:keybindings.vimKeysDescription')}
                  htmlFor="keybindings-vim"
                >
                  <Toggle id="keybindings-vim" checked={vimKeys} onChange={setVimKeys} />
                </SettingRow>
              </section>
            </div>
          </div>
        </div>
      </div>
      <FooterPortal slot="settings">
        <FooterButton onClick={onClose}>{t('common:close')}</FooterButton>
      </FooterPortal>
    </>
  );
}
