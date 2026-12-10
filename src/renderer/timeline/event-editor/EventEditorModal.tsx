import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import type { EditorView } from '@codemirror/view';
import { MarkdownEditor, FormatToolbar, isEditorPopupOpen } from '../../shared/markdown-editor';
import { suggestLinks } from '../../shared/suggest-links';
import { FooterPortal } from '../../components/footer-portal';
import { useConfirm } from '../../shared/confirm-dialog/confirm-provider';
import { openFromWikiLink, closeFromWikiLink } from '../../peek/stack';
import { timelinePort } from '../data/ports';
import { notesData } from '../../notes/data';
import {
  emptyBuffer,
  bufferFromEvent,
  effectiveTitle,
  validateBuffer,
  getColorPresetValue,
  buildTagChips,
  hasReservedTagPrefix,
  addTagsToText,
  removeTagFromText,
  weekdayColorForDateText,
  type EditorBuffer,
  type EditorMode,
} from './domain';
import { resolveInitialCursor } from './domain/initial-cursor';
import { ThemeProvider } from '../../theme';
import { ColorSelect } from './color-select';
import { isValidCustomTag } from '../../../shared/entity-tags';
import {
  buildEntityLabelMap,
  buildEntityTagLabelMap,
  applyEntityDelta,
} from '../../../shared/entity-labels';
import { TagContextMenu } from '../components/tag-context-menu';
import { showLabelOverrideEditor } from '../../shared/components/show-label-override-editor';
import { entityIndex as entityIndexStore } from '../../shared/entity-index';
import { buildEntityLink } from '../../shared/entity-link';
import { copyToClipboard } from '../../shared/clipboard';
import { useNewNoteMenuConfig, entityFromCreatedNote, type CreatedNote } from '../../notes/public';
import { useRelationshipEditorConfig } from '../../relationships/hooks/use-relationship-editor-config';
import { eventRelationshipDefaultReason } from './relationship-default-reason';
import { bufferEpochSeconds } from './domain/buffer-epoch-seconds';
import { CalendarProvider } from '../calendar/provider';
import { useTranslation } from '../../i18n';
import { createEventSaver, type ConflictPending } from './event-saver';
import type { SaveState } from './domain/save-status';
import './EventEditorModal.css';

function TagChipList({
  tagsText,
  body,
  systemTags,
  entityTagLabelMap,
  onRemoveCustomTag,
  onTagContextMenu,
}: {
  tagsText: string;
  body: string;
  systemTags: string[];
  entityTagLabelMap: Map<string, string>;
  onRemoveCustomTag: (tag: string) => void;
  onTagContextMenu: (raw: string, x: number, y: number) => void;
}) {
  const { t } = useTranslation();
  const chips = buildTagChips(tagsText, body, entityTagLabelMap, systemTags);
  if (chips.length === 0) return null;
  return (
    <div className="event-editor-tag-chips">
      {chips.map(({ raw, display, isEntity }) => (
        <span
          key={raw}
          className={`event-editor-tag-chip${isEntity ? ' entity-tag-chip--resolved' : ''}`}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onTagContextMenu(raw, e.clientX, e.clientY);
          }}
        >
          {display}
          {isValidCustomTag(raw) && (
            <button
              type="button"
              className="event-editor-tag-chip-remove"
              onClick={() => onRemoveCustomTag(raw)}
              aria-label={t('events:editor.removeTagAriaLabel', { tag: raw })}
            >
              ×
            </button>
          )}
        </span>
      ))}
    </div>
  );
}

type LoadState = 'loading' | 'ready' | 'load-error';

export interface EventEditorModalProps {
  campaignPath: string;
  mode: EditorMode;
  onClose: () => void;
  onSaved: () => void;
  onDeleted: () => void;
  /** Called immediately after every successful save, with the filename the
   *  event now has on disk. Fires before any banner/close timer, so the parent
   *  is notified even if the modal unmounts straight away. */
  onPersisted: (filename: string) => void;
  onOpenById?: (id: string) => void;
  onFilterByTag?: (tag: string) => void;
}

export function EventEditorModal({
  campaignPath,
  mode,
  onClose,
  onSaved,
  onDeleted,
  onPersisted,
  onOpenById,
  onFilterByTag,
}: EventEditorModalProps) {
  const { t } = useTranslation();
  const { confirm } = useConfirm();
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [buffer, setBuffer] = useState<EditorBuffer>(emptyBuffer());
  const [saveState, setSaveState] = useState<SaveState>('clean');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [conflictPending, setConflictPending] = useState<ConflictPending | null>(null);
  const [customMode, setCustomMode] = useState(false);
  const [tagMenu, setTagMenu] = useState<{ tag: string; x: number; y: number } | null>(null);
  const [entityIndex, setEntityIndex] = useState<
    Awaited<ReturnType<typeof notesData.getEntityIndex>>
  >([]);

  useEffect(() => {
    notesData
      .getEntityIndex(campaignPath)
      .then(setEntityIndex)
      .catch(() => {});
  }, [campaignPath]);

  useEffect(() => {
    return window.fsApi.onEntityDelta((delta) => {
      setEntityIndex((prev) => applyEntityDelta(prev, delta));
    });
  }, []);

  const suggestLinksForIndex = useCallback(
    (query: string) => suggestLinks(entityIndex, query),
    [entityIndex],
  );

  const knownIds = useMemo(() => new Set(entityIndex.map((e) => e.id)), [entityIndex]);
  const entityLabelMap = useMemo(() => buildEntityLabelMap(entityIndex), [entityIndex]);
  const entityTagLabelMap = useMemo(() => buildEntityTagLabelMap(entityIndex), [entityIndex]);

  const handleNewNoteCreated = useCallback((note: CreatedNote) => {
    setEntityIndex((prev) =>
      applyEntityDelta(prev, { op: 'add', entry: entityFromCreatedNote(note) }),
    );
  }, []);
  const newNoteMenuConfig = useNewNoteMenuConfig({
    campaignPath,
    entityIndex,
    onCreated: handleNewNoteCreated,
  });

  // Refs for stable access inside async callbacks without needing deps
  const bufferRef = useRef<EditorBuffer>(buffer);
  bufferRef.current = buffer;
  const callbacksRef = useRef({ onPersisted, onSaved, onDeleted });
  callbacksRef.current = { onPersisted, onSaved, onDeleted };

  // The key prop on EventEditorModal remounts it when the target changes, so
  // the saver is made once from the mount-time campaign and filename.
  const [saver] = useState(() =>
    createEventSaver({
      campaignPath,
      filename: mode.filename,
      getBuffer: () => bufferRef.current,
      setSaveState,
      setErrorMessage,
      setConflictPending,
      callbacks: () => callbacksRef.current,
    }),
  );

  const [tagInput, setTagInput] = useState('');

  const viewRef = useRef<EditorView | null>(null);

  const { liveExtensions: relationshipExtensions, contextMenu: editorContextMenu } =
    useRelationshipEditorConfig({
      entityIndex,
      defaultReason: eventRelationshipDefaultReason(buffer),
      onOpenNote: onOpenById,
      place: 'event',
      currentPath: () => `timeline/${saver.filename()}`,
      at: () => bufferEpochSeconds(bufferRef.current, CalendarProvider.get()),
      getDocText: () => bufferRef.current.body,
      extraMenuItems: newNoteMenuConfig.extraItems,
    });

  // Unmounting (closing, Ctrl+click or "Go to" a note) writes any unsaved edit.
  useEffect(() => () => saver.dispose(), [saver]);

  const loadTargetRef = useRef({ campaignPath, filename: mode.filename });

  // Load event on mount
  useEffect(() => {
    const target = loadTargetRef.current;
    timelinePort
      .getEvent(target.campaignPath, target.filename)
      .then(({ event, lastModified }) => {
        const loaded = bufferFromEvent(event);
        setBuffer(loaded);
        saver.loaded(loaded, lastModified);
        setCustomMode(getColorPresetValue(loaded.color) === '__custom__');
        setLoadState('ready');
      })
      .catch((err) => {
        console.error('[EventEditorModal] failed to load event', err);
        setLoadState('load-error');
      });
  }, [saver]);

  /** Replaces the buffer (ref first, so a save or close straight after sees it). */
  const applyEdit = useCallback(
    (patch: Partial<EditorBuffer>) => {
      bufferRef.current = { ...bufferRef.current, ...patch };
      setBuffer(bufferRef.current);
      saver.edited();
    },
    [saver],
  );

  const updateBuffer = useCallback(
    (patch: Partial<EditorBuffer>) => {
      applyEdit(patch);
      saver.scheduleAutosave();
    },
    [applyEdit, saver],
  );

  /** Close the editor, saving first if there are unsaved changes.
   * If the buffer is invalid (can't be saved), discard and close immediately
   * so a leave gesture can never trap the user. */
  const requestClose = useCallback(() => {
    if (saveState === 'saving') return;
    if (saver.hasUnsavedChanges() && validateBuffer(bufferRef.current) === null) {
      void saver.save({ closeAfterSave: true });
    } else {
      onClose();
    }
  }, [saveState, saver, onClose]);

  const handleTagInputKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const trimmed = tagInput.trim();
      if (!trimmed) return;
      const newText = addTagsToText(bufferRef.current.tagsText, trimmed);
      setTagInput('');
      if (newText === bufferRef.current.tagsText) return;
      applyEdit({ tagsText: newText });
      void saver.save({ silent: true });
    },
    [tagInput, applyEdit, saver],
  );

  const handleRemoveCustomTag = useCallback(
    (tag: string) => {
      updateBuffer({ tagsText: removeTagFromText(bufferRef.current.tagsText, tag) });
    },
    [updateBuffer],
  );

  // Escape + Ctrl+Enter: capture phase wins over CodeMirror keybindings.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // An open completion list (a relationship blank's choices, or a
        // `[[` link search) closes on this Escape — the modal must not also
        // close on the same keypress.
        if (isEditorPopupOpen(e.target)) return;
        e.stopPropagation();
        requestClose();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        if (saveState === 'saving') return;
        if (saver.hasUnsavedChanges()) {
          void saver.save({ closeAfterSave: true });
        } else {
          onClose();
        }
      }
    };
    document.addEventListener('keydown', onKey, { capture: true });
    return () => document.removeEventListener('keydown', onKey, { capture: true });
  }, [saveState, onClose, saver, requestClose]);

  // ---- Conflict overwrite: re-fetch mtime, then retry ----

  const handleOverwrite = useCallback(async () => {
    if (!conflictPending) return;
    try {
      const { lastModified: freshMtime } = await timelinePort.getEvent(
        campaignPath,
        saver.filename(),
      );
      if (conflictPending.kind === 'save') {
        await saver.save({ overrideMtime: freshMtime });
      } else {
        await saver.delete(freshMtime);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
      setSaveState('error');
      setConflictPending(null);
    }
  }, [conflictPending, campaignPath, saver]);

  // Ctrl/Cmd+S shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (saveState !== 'saving' && saveState !== 'saved') void saver.save();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [saveState, saver]);

  const handleDeleteClick = useCallback(async () => {
    const displayName = buffer.title || mode.filename;
    const ok = await confirm({
      title: t('events:editor.moveToTrashTitle'),
      message: t('events:editor.moveToTrashMessage', { name: displayName }),
      confirmLabel: t('events:editor.moveToTrash'),
      danger: true,
    });
    if (!ok) return;
    void saver.delete();
  }, [mode, buffer.title, saver, confirm, t]);

  const colorSelectValue = customMode ? '__custom__' : getColorPresetValue(buffer.color);
  const isCustomColor = colorSelectValue === '__custom__';
  const weekdayColorForEvent = weekdayColorForDateText(
    buffer.date,
    ThemeProvider.get().timeline.days,
  );

  const handleColorChange = useCallback(
    (v: string) => {
      if (v === '__custom__') {
        setCustomMode(true);
        // keep current color; user will type a hex
      } else {
        setCustomMode(false);
        applyEdit({ color: v });
        void saver.save({ silent: true });
      }
    },
    [applyEdit, saver],
  );

  // Placeholder for the override fields: the live effective title (body H1,
  // falling back to the title field), so it tracks the H1 as the user types.
  const titlePlaceholder = effectiveTitle(buffer) || t('events:editor.titlePlaceholder');
  const isBusy = saveState === 'saving' || saveState === 'saved';

  const footerSlot = (
    <div className="event-editor-footer-btns">
      <button
        type="button"
        className="event-editor-btn event-editor-btn--danger"
        onClick={() => void handleDeleteClick()}
        disabled={isBusy || loadState !== 'ready'}
      >
        {t('common:delete')}
      </button>
      <button
        type="button"
        className="event-editor-btn"
        onClick={requestClose}
        disabled={saveState === 'saving'}
      >
        {t('common:close')}
      </button>
    </div>
  );

  return (
    <>
      <div
        className="event-editor-overlay"
        onClick={(e) => {
          if (e.target === e.currentTarget && !isBusy) requestClose();
        }}
      >
        <div className="event-editor-modal" data-testid="event-editor-modal">
          {/* Loading / load-error */}
          {loadState === 'loading' && (
            <div className="event-editor-loading">{t('common:loading')}</div>
          )}
          {loadState === 'load-error' && (
            <div className="event-editor-loading event-editor-loading--error">
              {t('events:editor.loadFailed')}
            </div>
          )}

          {loadState === 'ready' && (
            <>
              {/* Markdown editor */}
              <div className="event-editor-body">
                <MarkdownEditor
                  content={buffer.body}
                  onChange={(s) => updateBuffer({ body: s })}
                  viewRef={viewRef}
                  initialCursor={resolveInitialCursor(mode, buffer.body.length)}
                  wikiLinks={{
                    suggest: suggestLinksForIndex,
                    onOpen: onOpenById,
                    onHover: openFromWikiLink,
                    onHoverEnd: closeFromWikiLink,
                    knownIds,
                    entityLabels: entityLabelMap,
                  }}
                  contextMenu={editorContextMenu}
                  liveExtensions={relationshipExtensions}
                />
              </div>

              {/* Error banner — sits just above the controls */}
              {saveState === 'error' && errorMessage && (
                <div className="event-editor-error">⚠ {errorMessage}</div>
              )}

              {/* Bottom controls */}
              <div className="event-editor-controls">
                {/* Row 1: colour + tag input + tag chips */}
                <div className="event-editor-row event-editor-row--controls">
                  <div className="event-editor-control-field">
                    <span className="event-editor-field-label">
                      {t('events:editor.eventColour')}
                    </span>
                    <div className="event-editor-color-row event-editor-color-row--inline">
                      <ColorSelect
                        presets={ThemeProvider.get().timeline.eventColorPresets}
                        value={colorSelectValue}
                        weekdayColor={weekdayColorForEvent}
                        customColor={isCustomColor ? buffer.color : undefined}
                        onChange={handleColorChange}
                        ariaLabel={t('events:editor.eventColourAriaLabel')}
                      />
                      {isCustomColor && (
                        <input
                          type="text"
                          className="event-editor-input event-editor-color-custom"
                          value={buffer.color}
                          onChange={(e) => updateBuffer({ color: e.target.value })}
                          onBlur={saver.flushAutosave}
                          placeholder="#c43"
                          autoComplete="off"
                        />
                      )}
                      <span
                        className="event-editor-color-swatch"
                        style={{
                          background: buffer.color || weekdayColorForEvent || 'transparent',
                        }}
                        title={
                          buffer.color || weekdayColorForEvent || t('events:editor.weekdayDefault')
                        }
                      />
                    </div>
                  </div>
                  <div className="event-editor-label-field event-editor-label-field--tags">
                    <span className="event-editor-field-label">{t('events:editor.tags')}</span>
                    <input
                      type="text"
                      className="event-editor-input event-editor-tag-input"
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={handleTagInputKeyDown}
                      placeholder={t('events:editor.addTagsPlaceholder')}
                      autoComplete="off"
                      aria-label={t('events:editor.addTagsAriaLabel')}
                    />
                    {hasReservedTagPrefix(tagInput) && (
                      <span className="event-editor-field-warning">
                        {t('events:editor.reservedTagPrefix')}
                      </span>
                    )}
                  </div>
                  <TagChipList
                    tagsText={buffer.tagsText}
                    body={buffer.body}
                    systemTags={buffer.systemTags}
                    entityTagLabelMap={entityTagLabelMap}
                    onRemoveCustomTag={handleRemoveCustomTag}
                    onTagContextMenu={(raw, x, y) => setTagMenu({ tag: raw, x, y })}
                  />
                </div>

                {/* Row 2: date + Tag Label + Link Label */}
                <div className="event-editor-row event-editor-row--meta">
                  <label className="event-editor-label-field event-editor-label-field--date">
                    <span className="event-editor-field-label">{t('events:editor.eventDate')}</span>
                    <input
                      type="text"
                      className="event-editor-input event-editor-date-input"
                      value={buffer.date}
                      onChange={(e) => updateBuffer({ date: e.target.value })}
                      onBlur={saver.flushAutosave}
                      // eslint-disable-next-line no-restricted-syntax -- not text
                      placeholder="4726-05-04T09:30"
                      autoComplete="off"
                      aria-label={t('events:editor.dateAriaLabel')}
                    />
                  </label>
                  <label className="event-editor-label-field">
                    <span className="event-editor-field-label">{t('events:editor.tagLabel')}</span>
                    <input
                      type="text"
                      className="event-editor-input"
                      value={buffer.tagLabelOverride}
                      onChange={(e) => updateBuffer({ tagLabelOverride: e.target.value })}
                      onBlur={saver.flushAutosave}
                      placeholder={titlePlaceholder}
                      autoComplete="off"
                    />
                  </label>
                  <label className="event-editor-label-field">
                    <span className="event-editor-field-label">{t('events:editor.linkLabel')}</span>
                    <input
                      type="text"
                      className="event-editor-input"
                      value={buffer.linkLabelOverride}
                      onChange={(e) => updateBuffer({ linkLabelOverride: e.target.value })}
                      onBlur={saver.flushAutosave}
                      placeholder={titlePlaceholder}
                      autoComplete="off"
                    />
                  </label>
                </div>
              </div>
            </>
          )}

          {/* Conflict overlay */}
          {conflictPending && (
            <div className="event-editor-conflict-overlay">
              <div className="event-editor-conflict-panel">
                <p className="event-editor-conflict-msg">{t('events:editor.conflictMessage')}</p>
                <div className="event-editor-conflict-btns">
                  <button
                    type="button"
                    className="event-editor-btn"
                    onClick={() => setConflictPending(null)}
                  >
                    {t('common:cancel')}
                  </button>
                  <button
                    type="button"
                    className="event-editor-btn event-editor-btn--danger"
                    onClick={() => void handleOverwrite()}
                  >
                    {t('events:editor.overwrite')}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {tagMenu && (
        <TagContextMenu
          tag={tagMenu.tag}
          filename={''}
          x={tagMenu.x}
          y={tagMenu.y}
          onClose={() => setTagMenu(null)}
          onEditTagLabel={(id) => showLabelOverrideEditor(id, 'tagLabel')}
          onResetTagLabel={(id) => void entityIndexStore.updateLabelOverride(id, 'tagLabel', null)}
          onGoTo={(id) => onOpenById?.(id)}
          onCopyLink={(id) => void copyToClipboard(buildEntityLink(id))}
          onRemoveTag={(_filename, tag) => handleRemoveCustomTag(tag)}
          onFilterByTag={(tag) => onFilterByTag?.(tag)}
        />
      )}

      <FooterPortal slot="center">
        <FormatToolbar
          viewRef={viewRef}
          isEditable={loadState === 'ready'}
          footerSlot={footerSlot}
        />
      </FooterPortal>
    </>
  );
}
