import { Fragment } from 'react';
import { highlightSegments } from './rank';
import './highlighted-text.css';

/** Renders `text` with every case-insensitive occurrence of `query` wrapped in a `<mark>`. */
export function HighlightedText({ text, query }: { text: string; query: string }) {
  return (
    <>
      {highlightSegments(text, query).map((segment, i) =>
        segment.match ? (
          <mark key={i} className="search-match">
            {segment.text}
          </mark>
        ) : (
          <Fragment key={i}>{segment.text}</Fragment>
        ),
      )}
    </>
  );
}
