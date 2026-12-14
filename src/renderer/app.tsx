import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { Footer, ViewType } from './components/footer';
import { NotesView } from './views/notes/notes-view';
import { TimelineView } from './views/timeline/timeline-view';
import { RelationshipsView } from './views/relationships/relationships-view';
import { DirectoryPicker } from './views/setup/directory-picker';
import { CampaignManager } from './views/campaigns/campaign-manager';
import { useCampaigns } from './hooks/useCampaigns';
import { ThemeProvider } from './theme';
import { useTranslation } from './i18n';
import { SearchOverlay } from './components/search-overlay';
import { CampaignSettingsModal } from './views/settings/campaign-settings-modal';
import { CampaignLoadOverlay } from './components/campaign-load-overlay';
import { notesData } from './notes/data';
import { timelinePort } from './timeline/data/ports';
import { initPeek, teardownPeek } from './peek/stack';
import type { EventListItem } from './timeline/data/types';
import type { EntityIndexEntry } from '../types/global';
import {
  buildEntityLabelMap,
  buildEntityTagLabelMap,
  applyEntityDelta,
} from '../shared/entity-labels';
import { applyWorkspaceDefaultTheme, applyCampaignTheme } from './views/settings/apply-theme';
import { defaultViewSettingsData } from './views/settings/default-view-settings-data';
import { resolveDefaultView } from './views/settings/domain/resolve-default-view';
import { useRelationshipLibrary } from './relationships/hooks/use-relationship-library';
import {
  RelationshipDisabledTracksProvider,
  RelationshipLibraryProvider,
} from './relationships/library-context';
import { useDisabledTracks } from './relationships/hooks/use-disabled-tracks';
import { viewForKey } from './relationships/domain/view-shortcut';
import { relationshipPreviewExtensions } from './relationships/editor/extensions';
import { placeForPath } from './relationships/domain/place-for-path';
import '../../src/index.css';

export default function App() {
  const { t } = useTranslation();
  const [currentView, setCurrentView] = useState<ViewType>('timeline');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pendingJumpFilename, setPendingJumpFilename] = useState<string | null>(null);
  const [pendingOpenNotePath, setPendingOpenNotePath] = useState<string | null>(null);
  const [pendingNoteMatchOffset, setPendingNoteMatchOffset] = useState<number | null>(null);
  const {
    rootDir,
    campaigns,
    activeCampaign,
    isLoading,
    loadProgress,
    loadResult,
    loadError,
    pendingEntityIndex,
    pendingLoadMessages,
    dismissLoadNotification,
    handleSetRootDir,
    handleCreateCampaign,
    handleOpenCampaign,
    handleCloseCampaign,
  } = useCampaigns();

  const [, forceRender] = useReducer((n: number) => n + 1, 0);

  // Re-render whenever the theme changes so ThemeProvider.get()-based inline
  // styles (e.g. the bootstrap splash) pick up the new colours immediately.
  useEffect(() => {
    const unsub = ThemeProvider.subscribe(() => forceRender());
    return unsub;
  }, []);

  // Apply the appropriate theme whenever the workspace root or active campaign changes.
  useEffect(() => {
    if (!rootDir) return;
    if (activeCampaign) {
      void applyCampaignTheme(rootDir, activeCampaign.path);
    } else {
      void applyWorkspaceDefaultTheme(rootDir);
    }
  }, [rootDir, activeCampaign?.path]); // eslint-disable-line react-hooks/exhaustive-deps

  // Initialise the visible view from the active campaign's saved default view.
  useEffect(() => {
    if (!activeCampaign) return;
    let cancelled = false;
    defaultViewSettingsData.getCampaignDefaultView(activeCampaign.path).then((saved) => {
      if (cancelled) return;
      setCurrentView(resolveDefaultView(saved));
    });
    return () => {
      cancelled = true;
    };
  }, [activeCampaign?.path]); // eslint-disable-line react-hooks/exhaustive-deps

  const entityIndexRef = useRef<EntityIndexEntry[]>([]);
  const [entityLabelMap, setEntityLabelMap] = useState<Map<string, string>>(new Map());
  const [entityTagLabelMap, setEntityTagLabelMap] = useState<Map<string, string>>(new Map());
  const relationshipLibrary = useRelationshipLibrary();
  const disabledTrackIds = useDisabledTracks(activeCampaign?.path ?? null);
  const relationshipLibraryRef = useRef(relationshipLibrary);
  relationshipLibraryRef.current = relationshipLibrary;

  useEffect(() => {
    if (!activeCampaign) return;
    const campaignPath = activeCampaign.path;

    if (pendingEntityIndex) {
      entityIndexRef.current = pendingEntityIndex;
      setEntityLabelMap(buildEntityLabelMap(pendingEntityIndex));
      setEntityTagLabelMap(buildEntityTagLabelMap(pendingEntityIndex));
      return;
    }

    entityIndexRef.current = [];
    setEntityLabelMap(new Map());
    setEntityTagLabelMap(new Map());
    let active = true;
    notesData
      .getEntityIndex(campaignPath)
      .then((index) => {
        if (active) {
          entityIndexRef.current = index;
          setEntityLabelMap(buildEntityLabelMap(index));
          setEntityTagLabelMap(buildEntityTagLabelMap(index));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
      entityIndexRef.current = [];
    };
    // pendingEntityIndex is intentionally omitted from deps: handleOpenCampaign
    // sets it and activeCampaign in the same React batch, so by the time this
    // effect fires on a path change, pendingEntityIndex already reflects the new
    // campaign. Adding it would cause a redundant re-run when it resets to null.
  }, [activeCampaign?.path]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep entityIndexRef and label maps in sync with file system renames/edits.
  useEffect(() => {
    return window.fsApi.onEntityDelta((delta) => {
      const updated = applyEntityDelta(entityIndexRef.current, delta);
      entityIndexRef.current = updated;
      setEntityLabelMap(buildEntityLabelMap(updated));
      setEntityTagLabelMap(buildEntityTagLabelMap(updated));
    });
  }, []); // stable — ref and setters are stable references

  useEffect(() => {
    if (!activeCampaign) return;
    const campaignPath = activeCampaign.path;
    initPeek({
      fetcher: async (path, signal) => {
        const content = await notesData.readNote(`${campaignPath}/${path}`);
        if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
        if (content !== null) return content;
        const filename = path.split('/').pop()!;
        const { event } = await timelinePort.getEvent(campaignPath, filename);
        return `# ${event.title}\n\n${event.body}`;
      },
      getEntityIndex: () => entityIndexRef.current,
      onOpenById: handleOpenById,
      getPreviewExtensions: ({ path, title }) =>
        relationshipPreviewExtensions({
          library: relationshipLibraryRef.current,
          title,
          place: placeForPath(path),
        }),
    });
    return () => teardownPeek();
  }, [activeCampaign?.path]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && activeCampaign) {
        e.preventDefault();
        e.stopPropagation(); // prevent CM6's searchKeymap from opening its own panel
        setIsSearchOpen(true);
      }
    }
    // Capture phase so we intercept before CM6's bubble-phase keydown handler.
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [activeCampaign]);

  useEffect(() => {
    function handleViewSwitch(e: KeyboardEvent) {
      if (!activeCampaign) return;
      const view = viewForKey(e);
      if (!view) return;
      e.preventDefault();
      setCurrentView(view);
    }
    window.addEventListener('keydown', handleViewSwitch, true);
    return () => window.removeEventListener('keydown', handleViewSwitch, true);
  }, [activeCampaign]);

  const handleJumpToEvent = useCallback((target: string | EventListItem) => {
    const filename = typeof target === 'string' ? target : target.filename;
    setCurrentView('timeline');
    setPendingJumpFilename(filename);
  }, []);

  const handleOpenNote = useCallback((path: string, matchOffset?: number) => {
    setCurrentView('notes');
    setPendingOpenNotePath(path);
    setPendingNoteMatchOffset(matchOffset ?? null);
  }, []);

  const handleOpenById = useCallback(
    (id: string) => {
      const entry = entityIndexRef.current.find((e) => e.id === id);
      if (!entry) return;
      if (entry.type === 'event') {
        handleJumpToEvent(entry.path.split('/').pop()!);
      } else if (entry.type === 'note') {
        handleOpenNote(entry.path);
      }
    },
    [handleJumpToEvent, handleOpenNote],
  );

  if (isLoading) {
    return (
      <div
        style={{
          height: '100vh',
          backgroundColor: ThemeProvider.get().bootstrap.bg,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: ThemeProvider.get().bootstrap.textDim,
        }}
      >
        {t('campaigns:setup.loadingWorkspace')}
      </div>
    );
  }

  // State 1: Pick Root Directory
  if (!rootDir) {
    return <DirectoryPicker onSelect={handleSetRootDir} />;
  }

  // States 2 & 3: share one tree so CampaignLoadOverlay is never remounted
  // between the campaign-list → active-campaign transition.
  const renderMainContent = () => {
    if (!activeCampaign) {
      return (
        <CampaignManager
          campaigns={campaigns}
          onOpen={handleOpenCampaign}
          onCreate={handleCreateCampaign}
          onChangeDir={() => handleSetRootDir('')}
          rootDir={rootDir}
        />
      );
    }

    const renderView = () => {
      switch (currentView) {
        case 'notes':
          return (
            <NotesView
              campaignPath={activeCampaign.path}
              campaignId={activeCampaign.id}
              pendingOpenNotePath={pendingOpenNotePath}
              onNoteOpenHandled={() => setPendingOpenNotePath(null)}
              pendingNoteMatchOffset={pendingNoteMatchOffset}
              onNoteMatchOffsetHandled={() => setPendingNoteMatchOffset(null)}
              onOpenEvent={handleJumpToEvent}
            />
          );
        case 'timeline':
          return (
            <TimelineView
              campaignPath={activeCampaign.path}
              pendingJumpFilename={pendingJumpFilename}
              onJumpHandled={() => setPendingJumpFilename(null)}
              onOpenById={handleOpenById}
              entityLabelMap={entityLabelMap}
              entityTagLabelMap={entityTagLabelMap}
            />
          );
        case 'relationships':
          return (
            <RelationshipsView
              campaignPath={activeCampaign.path}
              entityLabelMap={entityLabelMap}
              getEntityIndex={() => entityIndexRef.current}
              onOpenById={handleOpenById}
              onOpenEvent={handleJumpToEvent}
            />
          );
        default:
          return (
            <NotesView
              campaignPath={activeCampaign.path}
              campaignId={activeCampaign.id}
              pendingOpenNotePath={pendingOpenNotePath}
              onNoteOpenHandled={() => setPendingOpenNotePath(null)}
              pendingNoteMatchOffset={pendingNoteMatchOffset}
              onNoteMatchOffsetHandled={() => setPendingNoteMatchOffset(null)}
              onOpenEvent={handleJumpToEvent}
            />
          );
      }
    };

    return (
      <div
        style={{
          height: '100vh',
          backgroundColor: 'var(--theme-background)',
          color: 'var(--theme-text-primary)',
          fontFamily: 'var(--app-font)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <div style={{ flex: 1, overflow: 'hidden', display: 'flex' }}>{renderView()}</div>
        <Footer
          currentView={currentView}
          onChangeView={setCurrentView}
          onBackToCampaigns={handleCloseCampaign}
          onOpenSettings={() => setSettingsOpen(true)}
          settingsOpen={settingsOpen}
        />
        <SearchOverlay
          isOpen={isSearchOpen}
          campaignPath={activeCampaign.path}
          onClose={() => setIsSearchOpen(false)}
          onJumpToEvent={handleJumpToEvent}
          onOpenNote={handleOpenNote}
        />
        {settingsOpen && (
          <CampaignSettingsModal
            campaignName={activeCampaign.name}
            onClose={() => setSettingsOpen(false)}
            campaigns={campaigns}
            activeCampaign={activeCampaign}
            rootDir={rootDir}
          />
        )}
      </div>
    );
  };

  return (
    <RelationshipLibraryProvider value={relationshipLibrary}>
      <RelationshipDisabledTracksProvider value={disabledTrackIds}>
        {renderMainContent()}
        <CampaignLoadOverlay
          result={loadResult}
          progress={loadProgress}
          errorMessage={loadError}
          messages={pendingLoadMessages}
          onDismissNotification={dismissLoadNotification}
        />
      </RelationshipDisabledTracksProvider>
    </RelationshipLibraryProvider>
  );
}
