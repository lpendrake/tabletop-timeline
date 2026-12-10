import { useCallback } from 'react';
import { useTranslation } from '../../i18n';

interface MetaPanelProps {
  frontmatter: string;
  onChange: (value: string) => void;
}

/**
 * Editable panel for raw YAML frontmatter.
 * The editor never sees this content — it lives in FileState.frontmatter
 * and is recombined with the body only at save time.
 */
export function MetaPanel({ frontmatter, onChange }: MetaPanelProps) {
  const { t } = useTranslation();
  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value),
    [onChange],
  );

  return (
    <div className="meta-panel">
      <div className="meta-panel-label">{t('notes:metaPanel.heading')}</div>
      <textarea
        className="meta-panel-editor"
        value={frontmatter}
        onChange={handleChange}
        spellCheck={false}
        // eslint-disable-next-line no-restricted-syntax -- not text
        placeholder="title: My Note&#10;tags: []"
      />
    </div>
  );
}
