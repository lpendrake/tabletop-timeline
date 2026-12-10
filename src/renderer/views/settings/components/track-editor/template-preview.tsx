import { useMemo } from 'react';
import type { TrackLibrary, TrackSpec } from '../../../../../shared/relationships';
import { relationshipPreviewExtensions } from '../../../../relationships/editor/extensions';
import { MarkdownPreview } from '../../../../shared/markdown-editor/markdown-preview';
import type { TrackDraft } from '../../domain/track-draft';
import {
  previewDirectives,
  previewLibrary,
  previewTrackSpec,
  type PreviewSample,
} from '../../domain/track-preview';
import { useTranslation } from '../../../../i18n';

interface Props {
  draft: TrackDraft;
  actionKey: string;
  library: TrackLibrary;
  sample: PreviewSample;
  /** Note id to display label, so the sample notes show their names. */
  entityLabels: Map<string, string>;
  /** The template's own error, shown when there is nothing valid to preview. */
  templateError: string | undefined;
}

export function TemplatePreview({
  draft,
  actionKey,
  library,
  sample,
  entityLabels,
  templateError,
}: Props) {
  const { t } = useTranslation();
  // Extensions are rebuilt only when what the preview renders changes, not on every keystroke.
  const specKey = useMemo(() => {
    const spec = previewTrackSpec(draft, actionKey);
    return spec ? JSON.stringify(spec) : null;
  }, [draft, actionKey]);
  const extensions = useMemo(
    () =>
      specKey
        ? relationshipPreviewExtensions({
            library: previewLibrary(library, JSON.parse(specKey) as TrackSpec),
            title: '',
            place: 'event',
          })
        : undefined,
    [library, specKey],
  );
  const wikiLinks = useMemo(() => ({ entityLabels }), [entityLabels]);

  if (!specKey) {
    return (
      <p className="track-editor__help">{templateError ?? t('settings:trackEditor.noPreview')}</p>
    );
  }
  const { filled, empty } = previewDirectives(draft, actionKey, sample);
  return (
    <div className="track-editor__previews">
      <figure
        className="track-editor__preview"
        aria-label={t('settings:trackEditor.filledPreview')}
      >
        <figcaption className="track-editor__preview-caption">
          {t('settings:trackEditor.filled')}
        </figcaption>
        <MarkdownPreview content={filled} wikiLinks={wikiLinks} liveExtensions={extensions} />
      </figure>
      <figure className="track-editor__preview" aria-label={t('settings:trackEditor.emptyPreview')}>
        <figcaption className="track-editor__preview-caption">
          {t('settings:trackEditor.empty')}
        </figcaption>
        <MarkdownPreview content={empty} wikiLinks={wikiLinks} liveExtensions={extensions} />
      </figure>
    </div>
  );
}
