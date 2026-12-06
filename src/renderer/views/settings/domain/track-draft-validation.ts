import {
  STRICT_DECIMAL_RE,
  validateTrackForSave,
  type SpecError,
  type SpecErrorCode,
  type TemplateErrorCode,
  type TrackSpec,
} from '../../../../shared/relationships';
import type { BandDraft, TrackDraft } from './track-draft';

/**
 * Human messages by field path: `name`, `min`, `max`, `initial`, `step`, `rungs`, `actions`,
 * `band:<key>:start`, `band:<key>:label`, `rung:<key>`, `option:<key>`,
 * `action:<key>:label`, `action:<key>:template`, `action:<key>:kind`, and `track` for a problem with the track as a whole.
 */
export type FieldErrors = Map<string, string>;

export type DraftSpecResult = { ok: true; spec: TrackSpec } | { ok: false; errors: FieldErrors };

function isTemplateCode(code: SpecErrorCode): code is `template-${string}` {
  return code.startsWith('template-');
}

function addError(errors: FieldErrors, path: string, message: string): void {
  const existing = errors.get(path);
  errors.set(path, existing === undefined ? message : `${existing} ${message}`);
}

/** Parses a typed number; blank is `null`, anything that is not a plain decimal is `undefined`. */
export function parseNumber(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  return STRICT_DECIMAL_RE.test(trimmed) ? Number(trimmed) : undefined;
}

/** Typed numbers that could not be read; checks that compare them say nothing about those. */
interface Unreadable {
  band: boolean;
  min: boolean;
  max: boolean;
  initial: boolean;
  step: boolean;
}

interface Candidate {
  spec: TrackSpec;
  unreadable: Unreadable;
  /** Field errors for the numbers that could not be read. */
  errors: FieldErrors;
}

/** Builds a spec from the draft, substituting neutral numbers (and recording a field error) for unreadable input. */
function candidateFromDraft(draft: TrackDraft): Candidate {
  const errors: FieldErrors = new Map();
  const unreadable: Unreadable = {
    band: false,
    min: false,
    max: false,
    initial: false,
    step: false,
  };

  function number(
    text: string,
    path: string,
    field: keyof Unreadable,
    blank: 'unbounded' | 'required',
  ): number | null {
    const parsed = parseNumber(text);
    if (parsed === undefined || (parsed === null && blank === 'required')) {
      unreadable[field] = true;
      addError(errors, path, 'Enter a number.');
      return null;
    }
    return parsed;
  }

  const base = { id: draft.id, name: draft.name, actions: draft.actions.map((a) => ({ ...a })) };
  if (draft.kind === 'numeric') {
    const bands = draft.bands.map((b: BandDraft) => ({
      key: b.key,
      label: b.label,
      start: number(b.start, `band:${b.key}:start`, 'band', 'required') ?? 0,
    }));
    const spec: TrackSpec = {
      ...base,
      kind: 'numeric',
      min: number(draft.min, 'min', 'min', 'unbounded'),
      max: number(draft.max, 'max', 'max', 'unbounded'),
      initial: number(draft.initial, 'initial', 'initial', 'required') ?? 0,
      step: number(draft.step, 'step', 'step', 'required') ?? 1,
      showValue: draft.showValue,
      ...(bands.length > 0 ? { bands } : {}),
    };
    return { spec, unreadable, errors };
  }
  if (draft.kind === 'ordinal') {
    const spec: TrackSpec = {
      ...base,
      kind: 'ordinal',
      rungs: draft.rungs.map((r) => ({ ...r })),
      initial: draft.initial,
    };
    return { spec, unreadable, errors };
  }
  const spec: TrackSpec = {
    ...base,
    kind: 'categorical',
    options: draft.options.map((o) => ({ ...o })),
  };
  return { spec, unreadable, errors };
}

/** Whether an unreadable number makes this error's comparison meaningless. */
function isSuppressed(code: SpecErrorCode, unreadable: Unreadable): boolean {
  switch (code) {
    case 'band-out-of-order':
    case 'band-start-below-min':
    case 'band-start-above-max':
    case 'first-band-must-start-at-min':
      return unreadable.band || unreadable.min || unreadable.max;
    case 'min-above-max':
      return unreadable.min || unreadable.max;
    case 'initial-out-of-range':
      return unreadable.initial || unreadable.min || unreadable.max;
    case 'step-not-positive':
      return unreadable.step;
    default:
      return false;
  }
}

function templateMessage(code: TemplateErrorCode, role: string): string {
  switch (code) {
    case 'invalid-kind-for-track':
      return "This kind of action isn't available on this kind of track.";
    case 'missing-role':
    case 'duplicate-role':
      return `Template needs {${role}} exactly once.`;
    case 'missing-reason':
      return 'Every template needs {reason}.';
    case 'unknown-role':
      return `Template can't use {${role}}: it isn't a known blank.`;
    case 'role-not-used-by-kind':
      return `Template can't use {${role}} for this kind of action.`;
  }
}

function labelOf(items: readonly { key: string; label: string }[], key: string): string {
  return items.find((item) => item.key === key)?.label ?? key;
}

function boundsMessage(draft: TrackDraft): string {
  const min = draft.kind === 'numeric' ? draft.min.trim() : '';
  const max = draft.kind === 'numeric' ? draft.max.trim() : '';
  if (min !== '' && max !== '') return `Initial value must be between ${min} and ${max}.`;
  if (min !== '') return `Initial value must be at least ${min}.`;
  if (max !== '') return `Initial value must be at most ${max}.`;
  return 'Initial value is out of range.';
}

type Described = [path: string, message: string][];

/** The field path(s) and message(s) for one shared-layer error; empty when it names no field. */
function describeError(error: SpecError, draft: TrackDraft): Described {
  const { code } = error;
  const key = error.detail ?? '';
  const bands = draft.kind === 'numeric' ? draft.bands : [];
  const rungs = draft.kind === 'ordinal' ? draft.rungs : [];
  const options = draft.kind === 'categorical' ? draft.options : [];
  const bandIndex = bands.findIndex((b) => b.key === key);
  const band = bands[bandIndex];
  const min = draft.kind === 'numeric' ? draft.min.trim() : '';
  const max = draft.kind === 'numeric' ? draft.max.trim() : '';

  if (isTemplateCode(code)) {
    const split = key.lastIndexOf(':');
    const actionKey = key.slice(0, split);
    const role = key.slice(split + 1);
    const templateCode = code.slice('template-'.length) as TemplateErrorCode;
    return [[`action:${actionKey}:template`, templateMessage(templateCode, role)]];
  }

  switch (code) {
    case 'duplicate-action-key':
      return [[`action:${key}:label`, 'Duplicates another action.']];
    case 'duplicate-band-key':
      return [[`band:${key}:label`, 'Duplicates another band.']];
    case 'duplicate-rung-key':
      return [[`rung:${key}`, 'Duplicates another rung.']];
    case 'duplicate-option-key':
      return [[`option:${key}`, 'Duplicates another option.']];
    case 'duplicate-action-label':
      return [
        [
          `action:${key}:label`,
          `Another action is already called “${labelOf(draft.actions, key).trim()}”.`,
        ],
      ];
    case 'duplicate-band-label':
      return [
        [`band:${key}:label`, `Another band is already called “${labelOf(bands, key).trim()}”.`],
      ];
    case 'duplicate-rung-label':
      return [[`rung:${key}`, `Another rung is already called “${labelOf(rungs, key).trim()}”.`]];
    case 'duplicate-option-label':
      return [
        [`option:${key}`, `Another option is already called “${labelOf(options, key).trim()}”.`],
      ];
    case 'empty-label': {
      // The code does not say which list the item is in, so check them all.
      const message = 'Give this a name.';
      const described: Described = [];
      if (draft.actions.some((a) => a.key === key && a.label.trim() === '')) {
        described.push([`action:${key}:label`, message]);
      }
      if (band && band.label.trim() === '') described.push([`band:${key}:label`, message]);
      if (rungs.some((r) => r.key === key && r.label.trim() === '')) {
        described.push([`rung:${key}`, message]);
      }
      if (options.some((o) => o.key === key && o.label.trim() === '')) {
        described.push([`option:${key}`, message]);
      }
      return described;
    }
    case 'band-out-of-order': {
      const previous = bands[bandIndex - 1];
      const prevText = previous
        ? `${previous.label} (${previous.start.trim()})`
        : 'the band before it';
      return [
        [
          `band:${key}:start`,
          `Band starts must go up: ${prevText} comes before ${band?.label ?? key} (${band?.start.trim() ?? ''}).`,
        ],
      ];
    }
    case 'band-start-below-min':
      return [[`band:${key}:start`, `A band can't start below the minimum (${min}).`]];
    case 'band-start-above-max':
      return [[`band:${key}:start`, `A band can't start above the maximum (${max}).`]];
    case 'first-band-must-start-at-min':
      return [[`band:${key}:start`, 'The first band must start at the minimum.']];
    case 'min-above-max':
      return [['min', "The minimum can't be above the maximum."]];
    case 'no-rungs':
      return [['rungs', 'Add at least one rung.']];
    case 'unknown-initial-rung':
      return [['initial', 'Pick the rung to start on.']];
    case 'empty-name':
      return [['name', 'Give the track a name.']];
    case 'no-actions':
      return [['actions', 'Add at least one action.']];
    case 'initial-out-of-range':
      return [['initial', boundsMessage(draft)]];
    case 'step-not-positive':
      return [['step', 'Step must be more than 0.']];
    case 'deleted-id':
      return [['track', 'This track was deleted and its id cannot be reused.']];
    case 'built-in':
      return [['track', "Built-in tracks can't be changed."]];
    case 'built-in-name-changed':
      return [['name', "A built-in track's name can't be changed."]];
    case 'built-in-actions-changed':
      return [['actions', "A built-in track's actions can't be changed."]];
    case 'built-in-option-changed':
      return [[`option:${key}`, "A built-in option can't be changed or removed."]];
    case 'kind-changed':
      return [['track', "A saved track's kind can't be changed."]];
    case 'action-kind-changed':
      return [[`action:${key}:kind`, "A saved action's kind can't be changed."]];
    case 'unknown-track':
      return [['track', 'This track no longer exists.']];
    case 'no-workspace':
      return [['track', "No workspace folder is set, so the track can't be saved."]];
    default: {
      const _exhaustive: never = code;
      return _exhaustive;
    }
  }
}

/**
 * The field messages for errors from validating or saving this draft. An error that names no
 * field is shown on the track as a whole, so it is never dropped.
 */
export function fieldErrorsFrom(errors: readonly SpecError[], draft: TrackDraft): FieldErrors {
  const fieldErrors: FieldErrors = new Map();
  for (const error of errors) {
    const described = describeError(error, draft);
    if (described.length === 0) {
      addError(fieldErrors, 'track', "This track can't be saved as it is.");
    }
    for (const [path, message] of described) addError(fieldErrors, path, message);
  }
  return fieldErrors;
}

/** Checks the draft: its spec (when every number is readable and the shared validation passes) and its field errors. */
function check(draft: TrackDraft): { spec: TrackSpec; ok: boolean; errors: FieldErrors } {
  const { spec, unreadable, errors } = candidateFromDraft(draft);
  const result = validateTrackForSave(spec);
  const numbersOk = errors.size === 0;
  if (!result.ok) {
    const shown = result.errors.filter((error) => !isSuppressed(error.code, unreadable));
    for (const [path, message] of fieldErrorsFrom(shown, draft)) addError(errors, path, message);
  }
  return { spec, ok: numbersOk && result.ok, errors };
}

/** Everything wrong with the draft, as a message per field path; empty when it can be saved. */
export function validateDraft(draft: TrackDraft): FieldErrors {
  return check(draft).errors;
}

/** The spec to save, or the field errors that stop it. */
export function draftToSpec(draft: TrackDraft): DraftSpecResult {
  const { spec, ok, errors } = check(draft);
  return ok ? { ok: true, spec } : { ok: false, errors };
}
