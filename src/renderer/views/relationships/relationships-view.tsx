import { GroupBySwitch } from '../../relationships/components/categorical-tab/group-by-switch';
import {
  CategoricalHint,
  CategoricalTab,
} from '../../relationships/components/categorical-tab/categorical-tab';
import { NumericTab } from '../../relationships/components/numeric-tab/numeric-tab';
import { PlaceholderTabBody } from '../../relationships/components/placeholder-tab-body';
import { Toolbar } from '../../relationships/components/toolbar';
import { TopBar } from '../../relationships/components/top-bar';
import { useColumnWidths } from '../../relationships/hooks/use-column-widths';
import { useRelationships } from '../../relationships/hooks/use-relationships';
import {
  useDisabledTracksContext,
  useRelationshipLibraryContext,
} from '../../relationships/library-context';
import type { EntityIndexEntry } from '../../../types/global';
import '../../relationships/components/relationships.css';
import '../../relationships/components/top-bar.css';
import '../../relationships/components/toolbar.css';
import '../../relationships/components/placeholder-tab-body.css';
import { useTranslation } from '../../i18n';

export interface RelationshipsViewProps {
  campaignPath: string;
  entityLabelMap: Map<string, string>;
  getEntityIndex: () => EntityIndexEntry[];
  onOpenById: (id: string) => void;
  onOpenEvent: (filename: string) => void;
}

export function RelationshipsView({
  campaignPath,
  entityLabelMap,
  getEntityIndex,
  onOpenById,
  onOpenEvent,
}: RelationshipsViewProps) {
  const { t } = useTranslation();
  const library = useRelationshipLibraryContext();
  const disabledTrackIds = useDisabledTracksContext();
  const state = useRelationships({
    campaignPath,
    library,
    disabledTrackIds,
    entityLabelMap,
    getEntityIndex,
  });
  const columnWidths = useColumnWidths(campaignPath);
  const { activeTrack } = state;

  return (
    <div className="rel-view" data-testid="relationships-view">
      <TopBar
        tabs={state.tabs}
        activeTrackId={state.activeTrackId}
        onSelectTab={state.selectTab}
        asOfLabel={state.asOfLabel}
        problems={state.problems}
        entityIndex={state.entityIndex ?? []}
        onOpenById={onOpenById}
        onOpenEvent={onOpenEvent}
      />
      {activeTrack?.kind === 'numeric' ? (
        <NumericTab
          {...state}
          track={activeTrack}
          {...columnWidths}
          toolbar={<Toolbar {...state} />}
          onOpenById={onOpenById}
          onOpenEvent={onOpenEvent}
        />
      ) : activeTrack?.kind === 'categorical' && state.categorical ? (
        <CategoricalTab
          track={activeTrack}
          view={state.categorical}
          query={state.query}
          scopes={state.scopes}
          emptyMessage={state.emptyMessage}
          trackProblems={state.trackProblems}
          now={state.now}
          titleByPath={state.titleByPath}
          labelFor={state.labelFor}
          entityIndex={state.entityIndex}
          onOpenById={onOpenById}
          onOpenEvent={onOpenEvent}
          toolbar={
            <Toolbar {...state}>
              <GroupBySwitch groupBy={state.categorical.groupBy} onChange={state.setGroupBy} />
              <CategoricalHint />
            </Toolbar>
          }
        />
      ) : activeTrack ? (
        <>
          <Toolbar {...state} />
          <PlaceholderTabBody
            {...state}
            track={activeTrack}
            emptyStateTrackName={activeTrack.name}
            onOpenById={onOpenById}
            onOpenEvent={onOpenEvent}
          />
        </>
      ) : (
        <div className="rel-empty">{t('relationships:view.noTracks')}</div>
      )}
    </div>
  );
}
