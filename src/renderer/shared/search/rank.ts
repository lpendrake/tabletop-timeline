/**
 * Pure text ranking for searchable lists (context menu items, folder picker
 * entries, etc). No fuzzy matching — a candidate either matches (with a
 * rank telling how good the match is) or it doesn't.
 */

/** 0 = prefix match, 1 = word-prefix match, 2 = substring match. */
export type MatchRank = 0 | 1 | 2;

/** Characters that count as a word boundary just before a match. */
function isWordBoundary(char: string): boolean {
  return !/[\p{L}\p{N}]/u.test(char);
}

/**
 * Ranks how well `text` matches `query`, optionally also checking a list of
 * `keywords` and returning the best (lowest) rank found across all of them.
 *
 * The query is trimmed and compared case-insensitively. An empty (or
 * whitespace-only) query returns `null` — callers should treat that as
 * "no search is active" rather than "everything matches".
 */
export function rankMatch(
  text: string,
  query: string,
  keywords?: readonly string[],
): MatchRank | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;

  let best: MatchRank | null = null;
  const candidates = keywords ? [text, ...keywords] : [text];
  for (const candidate of candidates) {
    const rank = rankOne(candidate.toLowerCase(), q);
    if (rank !== null && (best === null || rank < best)) {
      best = rank;
    }
    if (best === 0) break;
  }
  return best;
}

function rankOne(lowerText: string, lowerQuery: string): MatchRank | null {
  if (lowerText.startsWith(lowerQuery)) return 0;

  let index = lowerText.indexOf(lowerQuery);
  if (index === -1) return null;

  // The first occurrence may be mid-word while a later one sits at a word
  // boundary (e.g. "Unhead head" vs "head") — check every occurrence and
  // keep the best rank found.
  const best: MatchRank = 2;
  while (index !== -1) {
    if (isWordBoundary(lowerText[index - 1])) return 1;
    index = lowerText.indexOf(lowerQuery, index + 1);
  }
  return best;
}

/**
 * Ranges `[start, end)` (indices into `text`) of every non-overlapping,
 * case-insensitive occurrence of the trimmed `query` in `text`, in order.
 * An empty (or whitespace-only) query returns `[]`.
 */
export function matchRanges(text: string, query: string): Array<[number, number]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const lowerText = text.toLowerCase();
  // toLowerCase can change length for a few characters; ranges would then be
  // misaligned, so highlight nothing rather than the wrong text.
  if (lowerText.length !== text.length) return [];
  const ranges: Array<[number, number]> = [];
  let index = lowerText.indexOf(q);
  while (index !== -1) {
    ranges.push([index, index + q.length]);
    index = lowerText.indexOf(q, index + q.length);
  }
  return ranges;
}

/**
 * Sorts ranked candidates by rank (lower is better), keeping the original
 * input order for ties.
 */
export function compareRanked<T extends { rank: MatchRank; index: number }>(a: T, b: T): number {
  return a.rank - b.rank || a.index - b.index;
}

export interface HighlightSegment {
  text: string;
  match: boolean;
}

/** Splits `text` into matched / unmatched segments for the trimmed `query`. */
export function highlightSegments(text: string, query: string): HighlightSegment[] {
  const segments: HighlightSegment[] = [];
  let cursor = 0;
  for (const [start, end] of matchRanges(text, query)) {
    if (start > cursor) segments.push({ text: text.slice(cursor, start), match: false });
    segments.push({ text: text.slice(start, end), match: true });
    cursor = end;
  }
  if (cursor < text.length || segments.length === 0) {
    segments.push({ text: text.slice(cursor), match: false });
  }
  return segments;
}
