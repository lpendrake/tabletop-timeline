import { useEffect, useMemo, useRef, useState } from 'react';
import type { ActionKind, SpecError, TrackSpec } from '../../../shared/relationships';
import * as edit from './domain/track-draft';
import type { TrackDraft } from './domain/track-draft';
import {
  draftToSpec,
  fieldErrorsFrom,
  validateDraft,
  type FieldErrors,
} from './domain/track-draft-validation';

interface Options {
  initial: TrackDraft;
  /** Resolves to the errors that stopped the save, or null once it succeeded. */
  onSave: (spec: TrackSpec) => Promise<SpecError[] | null>;
  onDirtyChange: (dirty: boolean) => void;
}

/**
 * Holds a draft in state and binds the domain edit operations to it. Dirty means the draft differs
 * from the baseline: `initial`, then the draft last saved.
 */
export function useTrackDraft({ initial, onSave, onDirtyChange }: Options) {
  const [baseline, setBaseline] = useState(initial);
  const [draft, setDraft] = useState(initial);
  // Bumped by every edit and save, so a save's errors that arrive after either are stale.
  const revision = useRef(0);
  const latestOnDirtyChange = useRef(onDirtyChange);
  latestOnDirtyChange.current = onDirtyChange;
  const [saveErrors, setSaveErrors] = useState<FieldErrors>(new Map());
  const [saving, setSaving] = useState(false);

  const errors = useMemo(() => validateDraft(draft), [draft]);
  const shownErrors = useMemo(() => new Map([...errors, ...saveErrors]), [errors, saveErrors]);
  const dirty = draft !== baseline;

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => () => latestOnDirtyChange.current(false), []);

  const apply = (change: (current: TrackDraft) => TrackDraft) => {
    revision.current++;
    setSaveErrors(new Map());
    setDraft(change);
  };

  const save = async () => {
    const result = draftToSpec(draft);
    if (!result.ok) {
      setSaveErrors(result.errors);
      return;
    }
    const saved = draft;
    const saveRevision = ++revision.current;
    setSaving(true);
    try {
      const failures = await onSave(result.spec);
      if (!failures) setBaseline(saved);
      if (saveRevision === revision.current) {
        setSaveErrors(failures ? fieldErrorsFrom(failures, saved) : new Map());
      }
    } finally {
      setSaving(false);
    }
  };

  return {
    draft,
    /** What blocks saving. */
    errors,
    /** Everything to show beside fields: `errors` plus those a failed save returned. */
    shownErrors,
    dirty,
    saving,
    save,
    setName: (name: string) => apply((d) => edit.setTrackName(d, name)),
    setMin: (min: string) => apply((d) => edit.setMin(d, min)),
    setMax: (max: string) => apply((d) => edit.setMax(d, max)),
    setStep: (step: string) => apply((d) => edit.setStep(d, step)),
    setShowValue: (show: boolean) => apply((d) => edit.setShowValue(d, show)),
    setInitial: (initialValue: string) => apply((d) => edit.setInitial(d, initialValue)),
    addBand: () => apply(edit.addDefaultBand),
    removeBand: (key: string) => apply((d) => edit.removeBand(d, key)),
    renameBand: (key: string, label: string) => apply((d) => edit.renameBand(d, key, label)),
    setBandStart: (key: string, start: string) => apply((d) => edit.setBandStart(d, key, start)),
    addRung: () => apply(edit.addDefaultRung),
    removeRung: (key: string) => apply((d) => edit.removeRung(d, key)),
    renameRung: (key: string, label: string) => apply((d) => edit.renameRung(d, key, label)),
    moveRung: (from: number, to: number) => apply((d) => edit.moveRung(d, from, to)),
    addOption: () => apply(edit.addDefaultOption),
    removeOption: (key: string) => apply((d) => edit.removeOption(d, key)),
    renameOption: (key: string, label: string) => apply((d) => edit.renameOption(d, key, label)),
    toggleOptionMutual: (key: string) => apply((d) => edit.toggleOptionMutual(d, key)),
    addAction: () => apply(edit.addDefaultAction),
    removeAction: (key: string) => apply((d) => edit.removeAction(d, key)),
    relabelAction: (key: string, label: string) => apply((d) => edit.relabelAction(d, key, label)),
    setActionTemplate: (key: string, template: string) =>
      apply((d) => edit.setActionTemplate(d, key, template)),
    setActionKind: (key: string, kind: ActionKind) =>
      apply((d) => edit.setActionKind(d, key, kind)),
    moveAction: (from: number, to: number) => apply((d) => edit.moveAction(d, from, to)),
  };
}

export type TrackDraftEditor = ReturnType<typeof useTrackDraft>;
