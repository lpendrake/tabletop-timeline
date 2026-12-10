import { useEffect, useState } from 'react';
import { relationshipsData } from '../data';

/**
 * Loads the ids of the tracks the open campaign has turned off and keeps them
 * fresh via `relationshipsData.onDisabledTracksChanged`. Follows the open
 * campaign: the list is cleared and reloaded whenever `campaignPath` changes,
 * and is empty while none is open. Called once, at app level; every other consumer reads the result via
 * `RelationshipDisabledTracksProvider`/`useDisabledTracksContext`.
 */
export function useDisabledTracks(campaignPath: string | null): readonly string[] {
  const [ids, setIds] = useState<readonly string[]>([]);

  useEffect(() => {
    setIds([]);
    if (campaignPath === null) return;
    let active = true;
    relationshipsData
      .getDisabledTracks()
      .then((next) => {
        if (active) setIds(next);
      })
      .catch(() => {});
    const unsubscribe = relationshipsData.onDisabledTracksChanged((next) => {
      if (active) setIds(next);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [campaignPath]);

  return ids;
}
