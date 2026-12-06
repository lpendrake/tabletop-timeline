import { serialiseTemplate, type Role } from '../../../../shared/relationships';
import type { TrackDraft } from './track-draft';
import { parseNumber } from './track-draft-validation';

export interface PreviewSample {
  holder: string;
  observer: string;
}

export interface TemplatePreview {
  /** The action's directive with every blank filled with an example value. */
  filled: string;
  /** The same directive with every blank empty, as it is inserted. */
  empty: string;
}

/** A typed number, or `undefined` when it is blank or unreadable. */
function readable(text: string): number | undefined {
  return parseNumber(text) ?? undefined;
}

function exampleValues(draft: TrackDraft, sample: PreviewSample): Partial<Record<Role, string>> {
  const values: Partial<Record<Role, string>> = {
    holder: `[[${sample.holder}]]`,
    observer: `[[${sample.observer}]]`,
    reason: 'example reason',
  };
  if (draft.kind === 'numeric') {
    const floor = readable(draft.min) ?? -Infinity;
    const ceiling = readable(draft.max) ?? Infinity;
    values.amount = String(readable(draft.step) ?? 1);
    values.value = String(Math.min(ceiling, Math.max(floor, readable(draft.initial) ?? 0)));
  } else if (draft.kind === 'ordinal') {
    values.amount = '1';
    if (draft.rungs[0]) values.value = draft.rungs[0].key;
  } else if (draft.options[0]) {
    values.option = draft.options[0].key;
  }
  return values;
}

/**
 * The directive an action's template produces, filled with examples and left empty; both empty for an
 * unknown action. Works from the draft as typed, so it keeps rendering while other fields are invalid.
 */
export function previewDirectives(
  draft: TrackDraft,
  actionKey: string,
  sample: PreviewSample,
): TemplatePreview {
  const action = draft.actions.find((a) => a.key === actionKey);
  if (!action) return { filled: '', empty: '' };
  return {
    filled: serialiseTemplate(draft.id, action.key, action.template, exampleValues(draft, sample)),
    empty: serialiseTemplate(draft.id, action.key, action.template),
  };
}
