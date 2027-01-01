import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { timelinePort, calendarPort, ConflictError } from '../../timeline/data/ports';
import type { EventListItem, Session, State } from '../../timeline/data/types';
import {
  DEFAULT_SECONDS_PER_PIXEL,
  xToSeconds,
  type ViewState,
  type ViewportSize,
} from '../../timeline/math/zoom';
import { CalendarProvider } from '../../timeline/calendar/provider';
import { deriveInGameNowSeconds } from '../../shared/in-game-now';
import { createCalendar, resolveCalendar, GOLARION_ID } from '../../../shared/calendar';
import { addInGameDuration, type ExtendUnit } from '../../timeline/calendar/add-in-game-duration';
import { buildRescheduleFrontmatter } from './reschedule-domain';
import { ThemeProvider } from '../../theme';
import { Axis } from '../../timeline/render/axis';
import { Cards } from '../../timeline/render/cards.tsx';
import { NowMarker } from '../../timeline/render/now-marker';
import { SessionBands } from '../../timeline/render/session-bands.tsx';
import { usePan } from '../../timeline/interactions/usePan';
import { useZoom } from '../../timeline/interactions/useZoom';
import { useCardExpansion } from '../../timeline/interactions/useCardExpansion';
import { usePreviewSize } from '../../timeline/interactions/usePreviewSize';
import { useReschedule } from '../../timeline/interactions/useReschedule';
import { useQuickAddZones } from '../../timeline/interactions/useQuickAddZones';
import { useTimelineKeyboard } from '../../timeline/interactions/useTimelineKeyboard';
import { isContextMenuOpen } from '../../shared/context-menu';
import { useEventEditor } from '../../timeline/event-editor/useEventEditor';
import { deriveFilename } from '../../timeline/event-editor/domain';
import { EventEditorModal } from '../../timeline/event-editor/EventEditorModal';
import { NewEventModal } from '../../timeline/event-editor/new-event-modal';
import {
  sessionTagsForSeconds,
  computeSessionBandsFromSessions,
  computeSessionPills,
  findSessionPillAt,
  lastSessionEndSeconds,
} from '../../timeline/render/session-bands';
import { AdvanceTimePopover } from '../../timeline/render/AdvanceTimePopover';
import {
  applySessionUpdate,
  applySessionSave,
  applySessionDelete,
} from '../../timeline/interactions/session-transforms';
import {
  computeEventsNeedingSeshTagUpdate,
  mergeSeshTags,
} from '../../timeline/interactions/session-tag-sync';
import { useSessionMode } from '../../timeline/session-editor/use-session-mode';
import { yInRailZone } from '../../timeline/session-editor/session-mode';
import { useSessionEditor } from '../../timeline/session-editor/use-session-editor';
import { SessionEditorModal } from '../../timeline/session-editor/session-editor-modal';
import { FooterPortal } from '../../components/footer-portal';
import { FooterButton } from '../../components/footer-button';
import { loadSavedViewState, saveViewState } from './view-state-persistence';
import { useFilterState } from '../../timeline/filter/use-filter-state';
import { applyFilters, newFilterId } from '../../timeline/filter/logic';
import { FilterPanel } from '../../timeline/filter/filter-panel';
import { EventContextMenu } from '../../timeline/components/event-context-menu';
import {
  TimelineCanvasContextMenu,
  type CanvasContextMenuTarget,
} from '../../timeline/components/timeline-canvas-context-menu';
import { TagContextMenu } from '../../timeline/components/tag-context-menu';
import { revealInExplorer } from '../../shared/reveal-in-explorer';
import { buildEntityLink } from '../../shared/entity-link';
import { copyToClipboard } from '../../shared/clipboard';
import { entityIndex } from '../../shared/entity-index';
import { LabelOverrideEditor } from '../../shared/components/label-override-editor';
import { useTranslation } from '../../i18n';
import { useConfirm } from '../../shared/confirm-dialog/confirm-provider';
import { useRelationshipLibraryContext } from '../../relationships/library-context';
import '../../timeline/session-editor/session-mode.css';
import './timeline-view.css';

interface TimelineViewProps {
  campaignPath: string;
  /** When set, the timeline pans to this event filename and flashes the card. */
  pendingJumpFilename?: string | null;
  /** Called after the jump has been applied so the parent can clear the pending value. */
  onJumpHandled?: () => void;
  /** Navigate to a note by wiki-link ID (Ctrl+click from card expansions / event editor). */
  onOpenById?: (id: string) => void;
  /** Entity id → display label map for resolving [[id]] wiki links. */
  entityLabelMap: Map<string, string>;
  /** Entity id → tag label map for resolving id:XXXX tags to human-readable names. */
  entityTagLabelMap: Map<string, string>;
}

interface LoadedData {
  gameState: State | null;
  events: EventListItem[];
  sessions: Session[];
}

export function TimelineView({
  campaignPath,
  pendingJumpFilename,
  onJumpHandled,
  onOpenById,
  entityLabelMap,
  entityTagLabelMap,
}: TimelineViewProps) {
  const weekdays = ThemeProvider.get().timeline.days;
  const { t } = useTranslation();
  const { confirm } = useConfirm();
  const relationshipLibrary = useRelationshipLibraryContext();
  const [viewState, setViewState] = useState<ViewState>({
    centerSeconds: 0,
    secondsPerPixel: DEFAULT_SECONDS_PER_PIXEL,
  });
  const [viewportSize, setViewportSize] = useState<ViewportSize>({ width: 0, height: 0 });
  const [loadedData, setLoadedData] = useState<LoadedData>({
    gameState: null,
    events: [],
    sessions: [],
  });
  const [timelineError, setTimelineError] = useState<string | null>(null);
  const [advanceTimeAnchor, setAdvanceTimeAnchor] = useState<{ x: number; y: number } | null>(null);
  const [contextMenuTarget, setContextMenuTarget] = useState<{
    item: EventListItem;
    x: number;
    y: number;
  } | null>(null);
  const [canvasMenuTarget, setCanvasMenuTarget] = useState<CanvasContextMenuTarget | null>(null);
  const [tagMenuTarget, setTagMenuTarget] = useState<{
    filename: string;
    tag: string;
    x: number;
    y: number;
  } | null>(null);
  const [labelEditorTarget, setLabelEditorTarget] = useState<{
    entityId: string;
    target: 'tagLabel' | 'linkLabel';
  } | null>(null);

  const {
    filterState,
    activeCount,
    addFilter,
    removeFilter,
    toggleFilter,
    pinFilter,
    updateFilter,
  } = useFilterState(campaignPath);
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);

  const isInitialized = useRef(false);
  const resizingRef = useRef(false);
  const handleResizeDragChange = useCallback((active: boolean) => {
    resizingRef.current = active;
  }, []);

  const viewportRef = useRef<HTMLDivElement>(null);
  const dragLabelRef = useRef<HTMLDivElement>(null);

  const viewRef = useRef<ViewState>(viewState);
  const sizeRef = useRef<ViewportSize>(viewportSize);
  viewRef.current = viewState;
  sizeRef.current = viewportSize;

  const eventsRef = useRef<EventListItem[]>(loadedData.events);
  eventsRef.current = loadedData.events;

  const sessionsRef = useRef<Session[]>(loadedData.sessions);
  sessionsRef.current = loadedData.sessions;

  const gameStateRef = useRef<State | null>(null);
  gameStateRef.current = loadedData.gameState;

  // collapseRef breaks the circular dep: refreshEvents→collapse→useCardExpansion→pan→reschedule
  const collapseRef = useRef<() => void>(() => {});

  const refreshEvents = useCallback(async () => {
    try {
      const events = await timelinePort.listEvents(campaignPath);
      setLoadedData((d) => ({ ...d, events }));
      collapseRef.current();
    } catch (err) {
      console.error('[TimelineView] failed to refresh events', err);
    }
  }, [campaignPath]);

  // ---- Session persistence ----

  const applySessionTagsToEvent = useCallback(
    async (filename: string, sessions: Session[]): Promise<boolean> => {
      const ev = eventsRef.current.find((e) => e.filename === filename);
      if (!ev) return false;
      let secs: number;
      try {
        const cal = CalendarProvider.get();
        if (ev.epochSeconds != null) {
          secs = ev.epochSeconds;
        } else if (ev.date) {
          const parsed = cal.tryParse(ev.date);
          if (!parsed) return false;
          secs = cal.toEpochSeconds(parsed);
        } else {
          return false;
        }
      } catch {
        return false;
      }
      const computed = sessionTagsForSeconds(secs, sessions);
      const updatedTags = mergeSeshTags(ev.tags, computed);
      const { event: full, lastModified } = await timelinePort.getEvent(campaignPath, filename);
      await timelinePort.updateEvent(
        campaignPath,
        filename,
        {
          title: full.title,
          ...(full.epochSeconds != null ? { epochSeconds: full.epochSeconds } : {}),
          ...(updatedTags.length > 0 ? { tags: updatedTags } : {}),
          ...(full.color ? { color: full.color } : {}),
          ...(full.status ? { status: full.status } : {}),
        },
        full.body,
        lastModified,
      );
      return true;
    },
    [campaignPath],
  );

  const applySessionTagsToAllEvents = useCallback(
    async (sessions: Session[]): Promise<void> => {
      const toUpdate = computeEventsNeedingSeshTagUpdate(eventsRef.current, sessions);
      if (toUpdate.length === 0) return;
      for (const filename of toUpdate) {
        await applySessionTagsToEvent(filename, sessions);
      }
      await refreshEvents();
    },
    [applySessionTagsToEvent, refreshEvents],
  );

  const saveSessionUpdate = useCallback(
    async (updated: Session) => {
      const newSessions = applySessionUpdate(sessionsRef.current, updated);
      await timelinePort.putSessions(campaignPath, newSessions);
      setLoadedData((d) => ({ ...d, sessions: newSessions }));
      await applySessionTagsToAllEvents(newSessions);
    },
    [campaignPath, applySessionTagsToAllEvents],
  );

  const handleSessionSave = useCallback(
    async (saved: Session) => {
      const newSessions = applySessionSave(sessionsRef.current, saved);
      await timelinePort.putSessions(campaignPath, newSessions);
      setLoadedData((d) => ({ ...d, sessions: newSessions }));
      await applySessionTagsToAllEvents(newSessions);
    },
    [campaignPath, applySessionTagsToAllEvents],
  );

  const handleSessionDelete = useCallback(
    async (sessionId: string) => {
      const newSessions = applySessionDelete(sessionsRef.current, sessionId);
      await timelinePort.putSessions(campaignPath, newSessions);
      setLoadedData((d) => ({ ...d, sessions: newSessions }));
      await applySessionTagsToAllEvents(newSessions);
    },
    [campaignPath, applySessionTagsToAllEvents],
  );

  // ---- Session editor (modal state) ----

  const sessionEditor = useSessionEditor();

  // ---- Session mode (interaction controller) ----

  // Stable ref for use in pan's shouldIgnore callback
  const sessionModeActiveRef = useRef(false);

  const sessionMode = useSessionMode(viewportRef, viewRef, sizeRef, () => sessionsRef.current, {
    onSaveSession: saveSessionUpdate,
    onCreateSessionPrefill: (inGameStart, inGameEnd) => {
      sessionEditor.openCreate({ inGameStart, inGameEnd });
    },
  });

  // Keep stable ref in sync with React state
  sessionModeActiveRef.current = sessionMode.active;

  // Re-render handles synchronously after each DOM commit so handles stay
  // glued to their session endpoints during pan/zoom (useLayoutEffect fires
  // before the browser paints, matching legacy's synchronous renderTimeline).
  const renderSessionHandles = sessionMode.renderHandles;
  const sessionModeActive = sessionMode.active;
  useLayoutEffect(() => {
    if (!sessionModeActive) return;
    renderSessionHandles();
  }, [sessionModeActive, viewState, viewportSize, loadedData.sessions, renderSessionHandles]);

  // ---- Reschedule / pan ----

  const saveReschedule = useCallback(
    async (filename: string, newSeconds: number) => {
      try {
        const { event, lastModified } = await timelinePort.getEvent(campaignPath, filename);
        const cal = CalendarProvider.get();
        const frontmatter = buildRescheduleFrontmatter(event, newSeconds, sessionsRef.current);
        const desiredFilename = deriveFilename({
          title: event.title,
          date: cal.format(cal.fromEpochSeconds(newSeconds)),
          body: event.body,
          tagsText: '',
          color: '',
          tagLabelOverride: '',
          linkLabelOverride: '',
          systemTags: [],
          ...(event.id ? { id: event.id } : {}),
        });
        await timelinePort.updateEvent(
          campaignPath,
          filename,
          frontmatter,
          event.body,
          lastModified,
          desiredFilename,
        );
        await refreshEvents();
      } catch (err) {
        console.error('[saveReschedule] failed', err);
        const msg =
          err instanceof ConflictError
            ? t('timeline:view.rescheduleConflict', { filename })
            : t('timeline:view.rescheduleFailed');
        setTimelineError(msg);
        setTimeout(() => setTimelineError(null), 4000);
        // Rethrow so the reschedule module immediately reverts the card's DOM position.
        throw err;
      }
    },
    [campaignPath, refreshEvents, t],
  );

  const handleRemoveTag = useCallback(
    async (filename: string, tag: string) => {
      const { event, lastModified } = await timelinePort.getEvent(campaignPath, filename);
      const newTags = (event.tags ?? []).filter((t) => t !== tag);
      await timelinePort.updateEvent(
        campaignPath,
        filename,
        {
          title: event.title,
          ...(event.epochSeconds != null ? { epochSeconds: event.epochSeconds } : {}),
          ...(newTags.length > 0 ? { tags: newTags } : {}),
          ...(event.color ? { color: event.color } : {}),
          ...(event.status ? { status: event.status } : {}),
        },
        event.body,
        lastModified,
      );
      setLoadedData((d) => ({
        ...d,
        events: d.events.map((e) =>
          e.filename === filename ? { ...e, tags: newTags.length > 0 ? newTags : undefined } : e,
        ),
      }));
    },
    [campaignPath],
  );

  const reschedule = useReschedule(
    viewportRef,
    dragLabelRef,
    viewRef,
    sizeRef,
    () => eventsRef.current,
    saveReschedule,
  );

  const pan = usePan(viewportRef, viewRef, setViewState, {
    shouldIgnore: useCallback(
      (e: MouseEvent) =>
        (e.shiftKey && !!(e.target as HTMLElement).closest('.event-card')) ||
        (sessionModeActiveRef.current &&
          !!(e.target as HTMLElement).closest('.session-drag-handle, .session-pill')),
      [],
    ),
    isOtherDragActive: () =>
      resizingRef.current || reschedule.isActive() || sessionMode.isHandleDragging(),
  });
  useZoom(viewportRef, viewRef, sizeRef, setViewState);

  const [previewSize, savePreviewSize] = usePreviewSize();
  const { expansion, handleCardClick, collapse } = useCardExpansion(campaignPath, pan, () =>
    reschedule.wasActivated(),
  );
  // Keep the ref in sync so refreshEvents always calls the current collapse.
  collapseRef.current = collapse;

  const knownIds = useMemo(() => new Set(entityLabelMap.keys()), [entityLabelMap]);
  const editor = useEventEditor(campaignPath, refreshEvents, knownIds);

  const setInGameNow = useCallback(
    async (seconds: number) => {
      const current = gameStateRef.current;
      if (!current) return;
      const next: State = {
        ...current,
        in_game_now_seconds: seconds,
      };
      await timelinePort.putState(campaignPath, next);
      setLoadedData((d) => ({ ...d, gameState: next }));
    },
    [campaignPath],
  );

  const quickAdd = useQuickAddZones(viewportRef, {
    getView: () => viewRef.current,
    getViewport: () => sizeRef.current,
    isInteractionActive: () =>
      pan.isDragging() || reschedule.isActive() || sessionModeActiveRef.current,
    shouldSuppressClick: () =>
      pan.wasMoved() || reschedule.wasActivated() || sessionModeActiveRef.current,
    onQuickAdd: (seconds) => {
      const cal = CalendarProvider.get();
      editor.openNewEventPrompt(cal.format(cal.fromEpochSeconds(seconds)));
    },
    onSetNow: setInGameNow,
  });

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const { contentRect } = entries[0];
      setViewportSize({ width: contentRect.width, height: contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Load campaign data. Defined before the persist effect so React runs this
  // first when campaignPath changes, resetting isInitialized before persist fires.
  useEffect(() => {
    isInitialized.current = false;
    let cancelled = false;
    (async () => {
      try {
        // Initialise the calendar before anything is rendered.
        try {
          const [customSpecs, calId] = await Promise.all([
            calendarPort.listCustomCalendars(campaignPath),
            calendarPort.getCampaignCalendarId(),
          ]);
          CalendarProvider.init(createCalendar(resolveCalendar(calId ?? GOLARION_ID, customSpecs)));
        } catch (calErr) {
          console.error('[TimelineView] failed to load calendar, falling back to Golarion', calErr);
          CalendarProvider.initFromId(GOLARION_ID);
        }

        const [gameState, events, sessions] = await Promise.all([
          timelinePort.getState(campaignPath),
          timelinePort.listEvents(campaignPath),
          timelinePort.getSessions(campaignPath),
        ]);

        if (cancelled) return;
        setLoadedData({ gameState, events, sessions });

        // Restore saved view state, or default to centering on in-game now.
        const saved = loadSavedViewState(campaignPath);
        if (saved) {
          setViewState(saved);
        } else {
          let nowSeconds = 0;
          if (gameState.in_game_now_seconds != null) {
            nowSeconds = gameState.in_game_now_seconds;
          } else if (gameState.campaign_start_seconds != null) {
            nowSeconds = gameState.campaign_start_seconds;
          } else {
            const cal = CalendarProvider.get();
            const fallback = gameState.in_game_now || gameState.campaign_start;
            if (fallback) {
              const parsed = cal.tryParse(fallback);
              nowSeconds = parsed ? cal.toEpochSeconds(parsed) : 0;
            }
          }
          setViewState({ centerSeconds: nowSeconds, secondsPerPixel: DEFAULT_SECONDS_PER_PIXEL });
        }
        isInitialized.current = true;
      } catch (err) {
        console.error('[TimelineView] failed to load campaign data', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [campaignPath]);

  // Persist view state to localStorage on every change (debounced).
  // Guard: only runs after initial data load to avoid overwriting saved state.
  const persistDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!isInitialized.current) return;
    if (persistDebounceRef.current) clearTimeout(persistDebounceRef.current);
    persistDebounceRef.current = setTimeout(() => {
      saveViewState(campaignPath, viewState);
    }, 300);
    return () => {
      if (persistDebounceRef.current) clearTimeout(persistDebounceRef.current);
    };
  }, [campaignPath, viewState]);

  const handleAdvanceTimeSave = useCallback(
    async (newNow: string) => {
      const current = gameStateRef.current;
      if (!current) return;
      const cal = CalendarProvider.get();
      const parsed = cal.tryParse(newNow);
      const next: State = {
        ...current,
        ...(parsed != null ? { in_game_now_seconds: cal.toEpochSeconds(parsed) } : {}),
      };
      try {
        await timelinePort.putState(campaignPath, next);
        setLoadedData((d) => ({ ...d, gameState: next }));
      } catch (err) {
        console.error('[handleAdvanceTimeSave] failed', err);
        setTimelineError(t('timeline:view.advanceTimeFailed'));
        setTimeout(() => setTimelineError(null), 4000);
        throw err;
      }
    },
    [campaignPath, t],
  );

  const handleJumpToNow = useCallback(() => {
    const current = gameStateRef.current;
    if (!current) return;
    // With no in-game now recorded, jump to the start of the calendar.
    const derived = deriveInGameNowSeconds(current, CalendarProvider.get());
    const nowSeconds = Number.isFinite(derived) ? derived : 0;
    setViewState((v) => ({ ...v, centerSeconds: nowSeconds }));
  }, []);

  // Pan to a specific event and flash its card when triggered from the search overlay.
  useEffect(() => {
    if (!pendingJumpFilename || !loadedData.events.length) return;
    const ev = loadedData.events.find((e) => e.filename === pendingJumpFilename);
    if (!ev) return;
    let seconds: number;
    if (ev.epochSeconds != null) {
      seconds = ev.epochSeconds;
    } else if (ev.date) {
      const cal = CalendarProvider.get();
      const parsed = cal.tryParse(ev.date);
      if (!parsed) return;
      seconds = cal.toEpochSeconds(parsed);
    } else {
      return;
    }
    setViewState((v) => ({ ...v, centerSeconds: seconds }));
    onJumpHandled?.();
    const filename = pendingJumpFilename;
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(
        `.event-card[data-filename="${CSS.escape(filename)}"]`,
      );
      if (el) {
        el.classList.add('is-flashing');
        setTimeout(() => el.classList.remove('is-flashing'), 1200);
      }
    });
    // Run when the filename changes or when event data first loads (for the case where
    // the jump is requested before events are fetched).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingJumpFilename, loadedData.events.length]);

  const handleCardContextMenu = useCallback((item: EventListItem, x: number, y: number) => {
    if (sessionModeActiveRef.current) return;
    setContextMenuTarget({ item, x, y });
  }, []);

  // ---- Tag chip context menu (right-click on a card's tag chip) ----

  const handleTagContextMenu = useCallback(
    (filename: string, tag: string, x: number, y: number) => {
      if (sessionModeActiveRef.current) return;
      setTagMenuTarget({ filename, tag, x, y });
    },
    [],
  );

  const handleEditTagLabel = useCallback((entityId: string) => {
    setLabelEditorTarget({ entityId, target: 'tagLabel' });
  }, []);

  const handleResetTagLabel = useCallback((entityId: string) => {
    void entityIndex.updateLabelOverride(entityId, 'tagLabel', null);
  }, []);

  const handleGoToTagEntity = useCallback(
    (entityId: string) => {
      onOpenById?.(entityId);
    },
    [onOpenById],
  );

  const handleCopyTagLink = useCallback((entityId: string) => {
    void copyToClipboard(buildEntityLink(entityId));
  }, []);

  const handleFilterByTag = useCallback(
    (tag: string) => {
      addFilter({ id: newFilterId(), type: 'tag', enabled: true, pinned: false, tags: [tag] });
    },
    [addFilter],
  );

  // ---- Timeline canvas context menu (right-click on pill / rail / background) ----

  const handleViewportContextMenu = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return;
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    const view = viewRef.current;
    const size = sizeRef.current;

    const bands = computeSessionBandsFromSessions(sessionsRef.current, eventsRef.current);
    const pills = computeSessionPills(bands, sessionsRef.current, view, size);
    const hitSessionId = findSessionPillAt(pills, localX, localY);
    if (hitSessionId) {
      setCanvasMenuTarget({ kind: 'session', sessionId: hitSessionId, x: e.clientX, y: e.clientY });
      return;
    }

    const axisY = Math.floor(size.height * 0.8);
    const contextSeconds = xToSeconds(localX, view, size);
    if (yInRailZone(localY, axisY)) {
      setCanvasMenuTarget({ kind: 'rail', contextSeconds, x: e.clientX, y: e.clientY });
      return;
    }
    if (sessionModeActiveRef.current) return;
    setCanvasMenuTarget({ kind: 'background', contextSeconds, x: e.clientX, y: e.clientY });
  }, []);

  const handleExtendSession = useCallback(
    async (sessionId: string, unit: ExtendUnit) => {
      const session = sessionsRef.current.find((s) => s.id === sessionId);
      if (!session) return;
      const bands = computeSessionBandsFromSessions(sessionsRef.current, eventsRef.current);
      const band = bands.find((b) => b.sessionId === sessionId);
      if (!band) return;
      const newEnd = addInGameDuration(band.endSeconds, unit, CalendarProvider.get());
      await saveSessionUpdate({ ...session, inGameEndSeconds: newEnd });
    },
    [saveSessionUpdate],
  );

  const handleDeleteSessionFromCanvas = useCallback(
    async (sessionId: string) => {
      const session = sessionsRef.current.find((s) => s.id === sessionId);
      const ok = await confirm({
        title: t('timeline:view.deleteSessionTitle'),
        message: session
          ? t('timeline:view.deleteSessionWithIdMessage', { id: session.id })
          : t('timeline:view.deleteSessionMessage'),
        confirmLabel: t('common:delete'),
        danger: true,
      });
      if (!ok) return;
      await handleSessionDelete(sessionId);
    },
    [confirm, handleSessionDelete, t],
  );

  const handleCreateSessionAtPoint = useCallback(
    (contextSeconds: number) => {
      const cal = CalendarProvider.get();
      const startSeconds = contextSeconds;
      const endSeconds = addInGameDuration(startSeconds, 'day', cal);
      sessionEditor.openCreate({
        inGameStart: cal.format(cal.fromEpochSeconds(startSeconds)),
        inGameEnd: cal.format(cal.fromEpochSeconds(endSeconds)),
      });
    },
    [sessionEditor],
  );

  const handleCreateEventFromCanvas = useCallback(
    (contextSeconds: number) => {
      const cal = CalendarProvider.get();
      editor.openNewEventPrompt(cal.format(cal.fromEpochSeconds(contextSeconds)));
    },
    [editor],
  );

  const handleCreateSessionFromLast = useCallback(
    (contextSeconds: number) => {
      const cal = CalendarProvider.get();
      const bands = computeSessionBandsFromSessions(sessionsRef.current, eventsRef.current);
      const startSeconds = lastSessionEndSeconds(bands) ?? contextSeconds;
      sessionEditor.openCreate({
        inGameStart: cal.format(cal.fromEpochSeconds(startSeconds)),
        inGameEnd: cal.format(cal.fromEpochSeconds(contextSeconds)),
      });
    },
    [sessionEditor],
  );

  const filteredEvents = useMemo(
    () => applyFilters(loadedData.events, filterState, loadedData.sessions),
    [loadedData.events, filterState, loadedData.sessions],
  );

  const filteredEventsRef = useRef(filteredEvents);
  filteredEventsRef.current = filteredEvents;

  useTimelineKeyboard({
    isBlocked: () => !!(editor.editorMode || editor.newEventPrompt) || isContextMenuOpen(),
    getView: () => viewRef.current,
    getSize: () => sizeRef.current,
    setView: setViewState,
    getEvents: () => filteredEventsRef.current,
    getFocusedFilename: () => expansion?.filename ?? null,
    expandEvent: handleCardClick,
    collapse,
    quickAddShowAt: quickAdd.keyboardShowAt,
    quickAddHide: quickAdd.keyboardHide,
    createEventAt: (seconds) => {
      const cal = CalendarProvider.get();
      editor.openNewEventPrompt(cal.format(cal.fromEpochSeconds(seconds)));
    },
  });

  const inGameNowSeconds = deriveInGameNowSeconds(loadedData.gameState, CalendarProvider.get());
  // Derive the formatted "now" string from seconds for display purposes.
  const inGameNow = (() => {
    if (inGameNowSeconds !== Infinity) {
      const cal = CalendarProvider.get();
      return cal.format(cal.fromEpochSeconds(inGameNowSeconds));
    }
    return loadedData.gameState?.in_game_now || null;
  })();

  const anyModalOpen = !!(
    editor.editorMode ||
    editor.newEventPrompt ||
    sessionEditor.mode ||
    labelEditorTarget
  );

  return (
    <>
      <div
        ref={viewportRef}
        data-testid="timeline-viewport"
        data-width={viewportSize.width}
        data-height={viewportSize.height}
        data-center={viewState.centerSeconds}
        data-scale={viewState.secondsPerPixel}
        className={sessionMode.active ? 'is-session-mode' : undefined}
        onContextMenu={handleViewportContextMenu}
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          backgroundColor: 'var(--theme-background)',
          overflow: 'hidden',
          cursor: 'grab',
          userSelect: 'none',
        }}
      >
        <Axis view={viewState} size={viewportSize} weekdays={weekdays} />
        <SessionBands
          sessions={loadedData.sessions}
          events={filteredEvents}
          view={viewState}
          size={viewportSize}
          sessionMode={sessionMode.active}
          onPillClick={(sessionId) => {
            if (!sessionMode.isHandleDragging()) sessionEditor.openEdit(sessionId);
          }}
        />
        <Cards
          events={filteredEvents}
          view={viewState}
          size={viewportSize}
          weekdays={weekdays}
          inGameNowSeconds={inGameNowSeconds}
          expansion={expansion}
          previewSize={previewSize}
          onCardClick={sessionModeActiveRef.current ? undefined : handleCardClick}
          onPreviewSizeChange={savePreviewSize}
          onResizeDragChange={sessionModeActiveRef.current ? undefined : handleResizeDragChange}
          onEditClick={sessionModeActiveRef.current ? undefined : editor.openEdit}
          onDeleteClick={sessionModeActiveRef.current ? undefined : editor.requestDeleteFromCard}
          onContextMenu={sessionModeActiveRef.current ? undefined : handleCardContextMenu}
          onOpenById={onOpenById}
          onRemoveTag={sessionModeActiveRef.current ? undefined : handleRemoveTag}
          onTagContextMenu={sessionModeActiveRef.current ? undefined : handleTagContextMenu}
          entityLabelMap={entityLabelMap}
          entityTagLabelMap={entityTagLabelMap}
          relationshipLibrary={relationshipLibrary}
        />
        {inGameNow && (
          <NowMarker
            view={viewState}
            size={viewportSize}
            inGameNowSeconds={inGameNowSeconds}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setAdvanceTimeAnchor({ x: r.left, y: r.top });
            }}
          />
        )}

        {/* Drag-to-reschedule floating time label */}
        <div ref={dragLabelRef} className="reschedule-drag-label" style={{ display: 'none' }} />

        {/* Error toast (reschedule failures, advance-time failures) */}
        {timelineError && <div className="timeline-error-toast">{timelineError}</div>}

        {/* Card-delete conflict overlay (inline modal) */}
        {editor.cardDeleteConflict && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0,0,0,0.65)',
              zIndex: 1001,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                background: 'var(--theme-surface)',
                border: '1px solid var(--theme-border-strong)',
                borderRadius: 4,
                padding: '20px 24px',
                maxWidth: 400,
                textAlign: 'center',
              }}
            >
              <p
                style={{
                  margin: '0 0 16px',
                  color: 'var(--theme-text-primary)',
                  fontSize: 14,
                  lineHeight: 1.5,
                }}
              >
                {t('timeline:view.deleteConflictMessage', {
                  title: editor.cardDeleteConflict.title || editor.cardDeleteConflict.filename,
                })}
              </p>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
                <button
                  className="event-editor-btn"
                  onClick={() => void editor.resolveCardDeleteConflict('cancel')}
                >
                  {t('common:cancel')}
                </button>
                <button
                  className="event-editor-btn event-editor-btn--danger"
                  onClick={() => void editor.resolveCardDeleteConflict('overwrite')}
                >
                  {t('timeline:view.deleteAnyway')}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Filter panel — rendered above the footer when open, hidden while modals are open */}
      {filterPanelOpen && !anyModalOpen && (
        <FilterPanel
          filterState={filterState}
          events={loadedData.events}
          sessions={loadedData.sessions}
          inGameNow={inGameNow ?? ''}
          entityTagLabelMap={entityTagLabelMap}
          onAdd={addFilter}
          onRemove={removeFilter}
          onToggle={toggleFilter}
          onPin={pinFilter}
          onUpdate={updateFilter}
        />
      )}

      {/* Advance-time popover — rendered outside viewport via portal */}
      {advanceTimeAnchor && inGameNow && (
        <AdvanceTimePopover
          anchor={advanceTimeAnchor}
          currentNow={inGameNow}
          onSave={handleAdvanceTimeSave}
          onClose={() => setAdvanceTimeAnchor(null)}
        />
      )}

      {/* Event context menu */}
      {contextMenuTarget && (
        <EventContextMenu
          item={contextMenuTarget.item}
          x={contextMenuTarget.x}
          y={contextMenuTarget.y}
          onClose={() => setContextMenuTarget(null)}
          onEdit={(filename) => editor.openEdit(filename)}
          onDelete={(item) => editor.requestDeleteFromCard(item)}
          onEditTagLabel={(entityId) => setLabelEditorTarget({ entityId, target: 'tagLabel' })}
          onEditLinkLabel={(entityId) => setLabelEditorTarget({ entityId, target: 'linkLabel' })}
          onOpenInExplorer={(item) => {
            void revealInExplorer(`${campaignPath}/timeline/${item.filename}`);
          }}
          onCopyLink={(item) => {
            if (item.id) void copyToClipboard(buildEntityLink(item.id));
          }}
        />
      )}

      {/* Tag chip context menu (right-click on a card's tag chip) */}
      {tagMenuTarget && (
        <TagContextMenu
          tag={tagMenuTarget.tag}
          filename={tagMenuTarget.filename}
          x={tagMenuTarget.x}
          y={tagMenuTarget.y}
          onClose={() => setTagMenuTarget(null)}
          onEditTagLabel={handleEditTagLabel}
          onResetTagLabel={handleResetTagLabel}
          onGoTo={handleGoToTagEntity}
          onCopyLink={handleCopyTagLink}
          onRemoveTag={handleRemoveTag}
          onFilterByTag={handleFilterByTag}
        />
      )}

      {/* Timeline canvas context menu (session pill / rail / background) */}
      {canvasMenuTarget && (
        <TimelineCanvasContextMenu
          target={canvasMenuTarget}
          onClose={() => setCanvasMenuTarget(null)}
          onEditSession={(sessionId) => sessionEditor.openEdit(sessionId)}
          onExtendSession={(sessionId, unit) => void handleExtendSession(sessionId, unit)}
          onDeleteSession={(sessionId) => void handleDeleteSessionFromCanvas(sessionId)}
          onCreateSessionAtPoint={handleCreateSessionAtPoint}
          onCreateEvent={handleCreateEventFromCanvas}
          onCreateSessionFromLast={handleCreateSessionFromLast}
          onSetNow={(contextSeconds) => void setInGameNow(contextSeconds)}
        />
      )}

      {/* New event title prompt */}
      {editor.newEventPrompt && (
        <NewEventModal
          error={editor.newEventPrompt.error}
          onCreate={(title) => {
            void editor.createOnly(title);
          }}
          onCreateAndOpen={(title) => {
            void editor.createAndOpen(title);
          }}
          onCancel={editor.cancelNewEventPrompt}
        />
      )}

      {/* Event editor modal — rendered outside viewport to avoid pan/zoom transform */}
      {editor.editorMode && (
        <EventEditorModal
          key={editor.editorMode.sessionId}
          campaignPath={campaignPath}
          mode={editor.editorMode}
          onClose={editor.closeEditor}
          onSaved={editor.handleSaved}
          onPersisted={editor.handlePersisted}
          onDeleted={editor.handleDeleted}
          onOpenById={onOpenById}
          onFilterByTag={handleFilterByTag}
        />
      )}

      {/* Session editor modal — rendered outside viewport */}
      {sessionEditor.mode && (
        <SessionEditorModal
          mode={sessionEditor.mode}
          sessions={loadedData.sessions}
          onClose={sessionEditor.close}
          onSave={async (saved) => {
            await handleSessionSave(saved);
            sessionEditor.close();
          }}
          onDelete={async (sessionId) => {
            await handleSessionDelete(sessionId);
            sessionEditor.close();
          }}
        />
      )}

      {/* Label override editor modal */}
      {labelEditorTarget && (
        <LabelOverrideEditor
          entityId={labelEditorTarget.entityId}
          target={labelEditorTarget.target}
          onClose={() => setLabelEditorTarget(null)}
        />
      )}

      {/* Footer buttons — hidden while any modal is open */}
      {!anyModalOpen && (
        <>
          <FooterPortal slot="far-left">
            <FooterButton
              variant={filterPanelOpen ? 'active' : 'default'}
              onClick={() => setFilterPanelOpen((open) => !open)}
              title={t('timeline:view.filterEventsTitle')}
            >
              {activeCount > 0
                ? t('timeline:view.filterWithCount', { count: activeCount })
                : t('timeline:view.filter')}
            </FooterButton>
          </FooterPortal>
          <FooterPortal slot="left">
            <FooterButton
              variant={sessionMode.active ? 'active' : 'default'}
              onClick={() => {
                if (!sessionMode.active) collapse();
                sessionMode.toggle();
              }}
              title={t('timeline:view.manageSessionsTitle')}
            >
              {sessionMode.active ? t('timeline:view.sessionClose') : t('timeline:view.session')}
            </FooterButton>
          </FooterPortal>
          <FooterPortal slot="center">
            <FooterButton
              variant="primary"
              onClick={() => {
                const cal = CalendarProvider.get();
                editor.openNewEventPrompt(
                  cal.format(cal.fromEpochSeconds(viewRef.current.centerSeconds)),
                );
              }}
              title={t('timeline:view.newEventTitle')}
            >
              {t('timeline:view.newEvent')}
            </FooterButton>
          </FooterPortal>
          <FooterPortal slot="right">
            <FooterButton onClick={handleJumpToNow} title={t('timeline:view.jumpToNowTitle')}>
              {t('timeline:view.now')}
            </FooterButton>
          </FooterPortal>
        </>
      )}
    </>
  );
}
