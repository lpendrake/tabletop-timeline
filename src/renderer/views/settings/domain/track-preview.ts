import {
  compileTrack,
  getSystemTrack,
  requiredRoles,
  serialiseTemplate,
  validateTemplate,
  type ActionKind,
  type Role,
  type TrackKind,
  type TrackLibrary,
  type TrackSpec,
} from '../../../../shared/relationships';
import type { TrackDraft } from './track-draft';
import { parseNumber } from './track-draft-validation';
import { t } from '../../../../shared/i18n';

export interface PreviewSample {
  holder: string;
  observer: string;
}

/** Stand-in note ids for previews when the campaign has no notes to use as examples. */
export const PLACEHOLDER_SAMPLE: PreviewSample = { holder: '0000', observer: '0001' };

/** What previews call the placeholder notes. */
function placeholderLabels(): [string, string][] {
  return [
    [PLACEHOLDER_SAMPLE.holder, t('settings:trackEditor.sampleHolder')],
    [PLACEHOLDER_SAMPLE.observer, t('settings:trackEditor.sampleObserver')],
  ];
}

/**
 * The sample a preview uses and the labels that name it: the campaign's own sample notes, or the
 * placeholders called "Holder" and "Observer" when it has none.
 */
export function resolvePreviewSample(
  sample: PreviewSample | null,
  entityLabels: Map<string, string>,
): { sample: PreviewSample; labels: Map<string, string> } {
  if (sample) return { sample, labels: entityLabels };
  return {
    sample: PLACEHOLDER_SAMPLE,
    labels: new Map([...entityLabels, ...placeholderLabels()]),
  };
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
    reason: t('settings:trackEditor.exampleReason'),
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

/**
 * A minimal spec for rendering one action's block: it compiles whenever that action's template is
 * valid, whatever else in the draft is wrong. Null when the template is invalid or the minimal spec
 * still cannot compile (an ordinal track with no rungs).
 */
export function previewTrackSpec(draft: TrackDraft, actionKey: string): TrackSpec | null {
  const spec = minimalSpec(draft, actionKey);
  return spec && 'track' in compileTrack(spec) ? spec : null;
}

function minimalSpec(draft: TrackDraft, actionKey: string): TrackSpec | null {
  const action = draft.actions.find((a) => a.key === actionKey);
  if (!action || !validateTemplate(action, draft.kind).ok) return null;
  const base = { id: draft.id, name: draft.name, actions: [{ ...action }] };
  if (draft.kind === 'numeric') {
    return {
      ...base,
      kind: 'numeric',
      min: null,
      max: null,
      initial: 0,
      step: 1,
      showValue: draft.showValue,
    };
  }
  if (draft.kind === 'ordinal') {
    const seen = new Set<string>();
    const rungs = draft.rungs
      .filter((r) => r.label.trim() !== '' && !seen.has(r.key) && seen.add(r.key))
      .map((r) => ({ ...r }));
    return { ...base, kind: 'ordinal', rungs, initial: rungs[0]?.key ?? '' };
  }
  return { ...base, kind: 'categorical', options: draft.options.map((o) => ({ ...o })) };
}

/**
 * The library with `spec` defined in place of any custom track of the same id. A built-in track
 * resolves from its system spec plus option additions, so the draft's options beyond the seeded
 * ones go in as additions instead.
 */
export function previewLibrary(library: TrackLibrary, spec: TrackSpec): TrackLibrary {
  const system = getSystemTrack(spec.id);
  if (system) {
    if (system.kind !== 'categorical' || spec.kind !== 'categorical') return library;
    const seeded = new Set(system.options.map((o) => o.key));
    const added = spec.options.filter((o) => !seeded.has(o.key));
    return { ...library, optionAdditions: { ...library.optionAdditions, [spec.id]: added } };
  }
  return { ...library, custom: [...library.custom.filter((t) => t.id !== spec.id), spec] };
}

/** Roles whose blank gets a prompt example in the template help. */
const EXAMPLE_PROMPT_ROLES = ['amount', 'value', 'option'] as const;
type ExamplePromptRole = (typeof EXAMPLE_PROMPT_ROLES)[number];

function hasExamplePrompt(role: Role): role is ExamplePromptRole {
  return (EXAMPLE_PROMPT_ROLES as readonly Role[]).includes(role);
}

/** One line naming the blanks an action of this kind needs on this kind of track, with a prompt example. */
export function templateHelp(kind: ActionKind, trackKind: TrackKind): string {
  const roles = requiredRoles(kind, trackKind);
  const blanks = roles.map((role) => `{${role}}`);
  const list =
    blanks.length > 1
      ? t('settings:trackEditor.blankList', {
          rest: blanks.slice(0, -1).join(', '),
          last: blanks[blanks.length - 1],
        })
      : (blanks[0] ?? '');
  const promptRole = roles.find(hasExamplePrompt);
  if (!promptRole) return t('settings:trackEditor.templateHelp', { blanks: list });
  const example = t(`settings:trackEditor.examplePrompt.${promptRole}`);
  return t('settings:trackEditor.templateHelpWithPrompt', {
    blanks: list,
    prompt: `{${promptRole}:${example}}`,
  });
}
