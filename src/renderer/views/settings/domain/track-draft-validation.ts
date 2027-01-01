import {
  STRICT_DECIMAL_RE,
  validateTrackForSave,
  type SpecError,
  type SpecErrorCode,
  type TemplateErrorCode,
  type TrackSpec,
} from '../../../../shared/relationships';
import type { BandDraft, TrackDraft } from './track-draft';
import { t } from '../../../../shared/i18n';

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
      addError(errors, path, t('settings:trackErrors.enterNumber'));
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
  const blank = `{${role}}`;
  switch (code) {
    case 'invalid-kind-for-track':
      return t('settings:trackErrors.kindNotAvailable');
    case 'missing-role':
    case 'duplicate-role':
      return t('settings:trackErrors.blankOnce', { blank });
    case 'missing-reason':
      return t('settings:trackErrors.reasonRequired');
    case 'unknown-role':
      return t('settings:trackErrors.unknownBlank', { blank });
    case 'role-not-used-by-kind':
      return t('settings:trackErrors.blankNotForKind', { blank });
  }
}

function labelOf(items: readonly { key: string; label: string }[], key: string): string {
  return items.find((item) => item.key === key)?.label ?? key;
}

function boundsMessage(draft: TrackDraft): string {
  const min = draft.kind === 'numeric' ? draft.min.trim() : '';
  const max = draft.kind === 'numeric' ? draft.max.trim() : '';
  if (min !== '' && max !== '') return t('settings:trackErrors.initialBetween', { min, max });
  if (min !== '') return t('settings:trackErrors.initialAtLeast', { min });
  if (max !== '') return t('settings:trackErrors.initialAtMost', { max });
  return t('settings:trackErrors.initialOutOfRange');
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
      return [[`action:${key}:label`, t('settings:trackErrors.duplicateAction')]];
    case 'duplicate-band-key':
      return [[`band:${key}:label`, t('settings:trackErrors.duplicateBand')]];
    case 'duplicate-rung-key':
      return [[`rung:${key}`, t('settings:trackErrors.duplicateRung')]];
    case 'duplicate-option-key':
      return [[`option:${key}`, t('settings:trackErrors.duplicateOption')]];
    case 'duplicate-action-label':
      return [
        [
          `action:${key}:label`,
          t('settings:trackErrors.duplicateActionLabel', {
            label: labelOf(draft.actions, key).trim(),
          }),
        ],
      ];
    case 'duplicate-band-label':
      return [
        [
          `band:${key}:label`,
          t('settings:trackErrors.duplicateBandLabel', { label: labelOf(bands, key).trim() }),
        ],
      ];
    case 'duplicate-rung-label':
      return [
        [
          `rung:${key}`,
          t('settings:trackErrors.duplicateRungLabel', { label: labelOf(rungs, key).trim() }),
        ],
      ];
    case 'duplicate-option-label':
      return [
        [
          `option:${key}`,
          t('settings:trackErrors.duplicateOptionLabel', { label: labelOf(options, key).trim() }),
        ],
      ];
    case 'empty-label': {
      // The code does not say which list the item is in, so check them all.
      const message = t('settings:trackErrors.emptyLabel');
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
      const bandWithStart = (label: string, start: string) =>
        t('settings:trackErrors.bandWithStart', { label, start });
      return [
        [
          `band:${key}:start`,
          t('settings:trackErrors.bandOutOfOrder', {
            previous: previous
              ? bandWithStart(previous.label, previous.start.trim())
              : t('settings:trackErrors.bandBefore'),
            band: bandWithStart(band?.label ?? key, band?.start.trim() ?? ''),
          }),
        ],
      ];
    }
    case 'band-start-below-min':
      return [[`band:${key}:start`, t('settings:trackErrors.bandBelowMin', { min })]];
    case 'band-start-above-max':
      return [[`band:${key}:start`, t('settings:trackErrors.bandAboveMax', { max })]];
    case 'first-band-must-start-at-min':
      return [[`band:${key}:start`, t('settings:trackErrors.firstBandAtMin')]];
    case 'min-above-max':
      return [['min', t('settings:trackErrors.minAboveMax')]];
    case 'no-rungs':
      return [['rungs', t('settings:trackErrors.noRungs')]];
    case 'unknown-initial-rung':
      return [['initial', t('settings:trackErrors.unknownInitialRung')]];
    case 'empty-name':
      return [['name', t('settings:trackErrors.emptyName')]];
    case 'no-actions':
      return [['actions', t('settings:trackErrors.noActions')]];
    case 'initial-out-of-range':
      return [['initial', boundsMessage(draft)]];
    case 'step-not-positive':
      return [['step', t('settings:trackErrors.stepNotPositive')]];
    case 'deleted-id':
      return [['track', t('settings:trackErrors.deletedId')]];
    case 'built-in':
      return [['track', t('settings:trackErrors.builtIn')]];
    case 'built-in-name-changed':
      return [['name', t('settings:trackErrors.builtInNameChanged')]];
    case 'built-in-actions-changed':
      return [['actions', t('settings:trackErrors.builtInActionsChanged')]];
    case 'built-in-option-changed':
      return [[`option:${key}`, t('settings:trackErrors.builtInOptionChanged')]];
    case 'kind-changed':
      return [['track', t('settings:trackErrors.kindChanged')]];
    case 'action-kind-changed':
      return [[`action:${key}:kind`, t('settings:trackErrors.actionKindChanged')]];
    case 'unknown-track':
      return [['track', t('settings:trackErrors.unknownTrack')]];
    case 'no-workspace':
      return [['track', t('settings:trackErrors.noWorkspace')]];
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
      addError(fieldErrors, 'track', t('settings:trackErrors.cannotSave'));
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
