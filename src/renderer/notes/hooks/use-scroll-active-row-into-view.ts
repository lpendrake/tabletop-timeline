import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * Scrolls the container's `[aria-current="page"]` row into view after `activeKey` changes.
 * The row can mount a commit after the key changes (its folders expand in a later update),
 * so the pending scroll is retried on every commit until the row exists.
 */
export function useScrollActiveRowIntoView(
  containerRef: RefObject<HTMLElement | null>,
  activeKey: string | null,
): void {
  const pending = useRef(false);

  useLayoutEffect(() => {
    pending.current = activeKey !== null;
  }, [activeKey]);

  useLayoutEffect(() => {
    if (!pending.current) return;
    const row = containerRef.current?.querySelector('[aria-current="page"]');
    if (!row) return;
    row.scrollIntoView({ block: 'nearest' });
    pending.current = false;
  });
}
