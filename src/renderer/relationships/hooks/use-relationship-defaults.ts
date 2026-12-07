import { useEffect, useState } from 'react';
import {
  EMPTY_RELATIONSHIP_DEFAULTS,
  type RelationshipDefaults,
} from '../../../shared/relationships';
import { relationshipsData } from '../data';

/**
 * The open campaign's defaults for new directives (holder, observer, value),
 * kept fresh via `relationshipsData.onDefaultsChanged` — they can change
 * without any file changing (settings, or a holder blank's "make it the
 * default holder" row).
 */
export function useRelationshipDefaults(): RelationshipDefaults {
  const [defaults, setDefaults] = useState<RelationshipDefaults>(EMPTY_RELATIONSHIP_DEFAULTS);

  useEffect(() => {
    let active = true;
    void relationshipsData.getDefaults().then((next) => {
      if (active) setDefaults(next);
    });
    const unsubscribe = relationshipsData.onDefaultsChanged((next) => {
      if (active) setDefaults(next);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return defaults;
}
