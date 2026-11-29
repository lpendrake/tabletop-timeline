import { HighlightText } from './highlight-text';
import { openFromWikiLink, closeFromWikiLink } from '../../peek/stack';

export interface EntityLinkProps {
  id: string;
  label: string;
  onOpenById: (id: string) => void;
  /** Search query whose matches are highlighted in the label. */
  query?: string;
  className?: string;
  /** `data-testid` for e2e specs to find this link. */
  testId?: string;
}

/** A holder/observer link: hover peeks the note, a click opens it (as wiki links do). Never toggles the row it sits in. */
export function EntityLink({
  id,
  label,
  onOpenById,
  query = '',
  className,
  testId,
}: EntityLinkProps) {
  return (
    <span
      data-testid={testId}
      className={`rel-entity-link${className ? ` ${className}` : ''}`}
      onMouseEnter={(e) => openFromWikiLink(id, e.currentTarget)}
      onMouseLeave={(e) => closeFromWikiLink(e.relatedTarget as Element | null)}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onOpenById(id);
      }}
    >
      <HighlightText text={label} query={query} />
    </span>
  );
}
