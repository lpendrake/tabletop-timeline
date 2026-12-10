import type { InvalidDirectiveEntry } from '../../../shared/relationships';
import { tabBodyNotice, type TabBodyNotice } from '../domain/tabs';
import type { ViewGroup } from '../domain/view-rows';
import { Trans, useTranslation } from '../../i18n';

function EmptyState({ trackName }: { trackName: string }) {
  return (
    <div className="rel-empty">
      <Trans
        ns="relationships"
        i18nKey="tabs.emptyTrack"
        components={{ slash: <code>/</code>, track: <>{trackName}</> }}
      />
    </div>
  );
}

/** One notice: the empty-track hint or the no-match message; nothing for no notice. */
export function NoticeView({ notice, trackName }: { notice: TabBodyNotice; trackName: string }) {
  if (!notice) return null;
  if (notice.kind === 'empty-track') return <EmptyState trackName={trackName} />;
  return <div className="rel-empty">{notice.message}</div>;
}

/** The empty-track hint or the no-match message when a tab body has no rows; nothing otherwise. */
export function TabNotice(props: {
  groups: readonly ViewGroup[];
  query: string;
  emptyMessage: string | null;
  trackName: string;
}) {
  const notice = tabBodyNotice(props.groups, props.query, props.emptyMessage);
  return <NoticeView notice={notice} trackName={props.trackName} />;
}

/** Invalid directives declared on the active track. */
export function TrackProblems({ problems }: { problems: readonly InvalidDirectiveEntry[] }) {
  const { t } = useTranslation();
  if (problems.length === 0) return null;
  return (
    <div className="rel-problems rel-track-problems">
      <h4 className="rel-problems-title">{t('relationships:problems.inTrack')}</h4>
      <ul>
        {problems.map((p) => (
          <li key={`${p.path}#${p.ordinal ?? p.from}`}>
            {p.messages.join('; ')} <span className="rel-problem-file">{p.path}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
