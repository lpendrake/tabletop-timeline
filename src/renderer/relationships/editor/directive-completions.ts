/**
 * Choices for a relationship directive's blank, offered through the editor's
 * shared autocompletion (the `completionSources` facet in `shared/markdown-editor`): notes for a holder or
 * observer, tags for an option, rungs for an ordinal value. The blank's own
 * text is the query — there is no separate input and no draft; picking
 * writes the chosen key/link into the value and moves the caret on to the
 * next blank, whose choices then open by themselves.
 *
 * Ranking, filtering and create rules are pure and live in
 * `domain/directive-values.ts`; this file only wires them to CodeMirror and
 * the host's lookups. Every lookup a list needs (notes, held tags, track
 * usage) is synchronous, so a list is worked out in the same keystroke that
 * asks for it and Tab/Enter never wait.
 */
import {
  acceptCompletion,
  completionStatus,
  pickedCompletion,
  selectedCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete';
import { MapMode, Prec, type EditorState, type Extension } from '@codemirror/state';
import { EditorView, ViewPlugin, keymap, type Command, type ViewUpdate } from '@codemirror/view';
import {
  noteIdOf,
  noteRoleValue,
  roleValue,
  type ActionKind,
  type ParsedDirective,
  type Role,
} from '../../../shared/relationships';
import type { PickerOption } from '../../shared/searchable-picker';
import {
  completionReactivates,
  completionSources,
  editorAutocompletion,
} from '../../shared/markdown-editor';
import { directivesIn } from './parsed-directives';
import {
  directiveSettings,
  type RelationshipCompletionOptions,
  type TrackUsageQuery,
} from './config';
import { adjacentSlot, roleHasChoices } from '../domain/directive-layout';
import { displayFor, liveSlotAt, moveToAdjacentBlank } from './directives';
import {
  allowsCreateOption,
  filterHeldOptions,
  matchNoteOptions,
  observersHoldingTag,
  rankLabelled,
  pinnedDefaultHolder,
  sectionName,
  sectionNotes,
  shouldOfferCreateOption,
  unionHeldTags,
  type NoteUsage,
  type NoteSection,
  type SectionedNote,
} from '../domain/directive-values';
import { t } from '../../../shared/i18n';

/** At most this many notes are listed; typing narrows the rest. */
const NOTE_LIMIT = 50;

/**
 * Writes `value` into the blank at `from`–`to` and selects the next blank's
 * value (or puts the caret just past the directive after the last one), as
 * one transaction and one undo step.
 */
export function writeAndAdvance(
  view: EditorView,
  completion: Completion | null,
  from: number,
  to: number,
  value: string,
): void {
  const changes = view.state.changes({ from, to, insert: value });
  // The next blank is found in the directive as it is now and mapped through
  // the write, rather than by building the new state just to look (which would
  // parse the whole document an extra time on every pick).
  const directive = directivesIn(view.state).find((d) => d.from <= from && to <= d.to);
  const next = directive ? adjacentSlot(directive, to, 1) : null;
  const after = (pos: number) => changes.mapPos(pos, 1);
  // Like Tab, arriving in the next blank selects its whole value.
  const selection = next
    ? { anchor: after(next.from), head: after(next.to) }
    : { anchor: directive ? after(directive.to) : from + value.length };
  view.dispatch({
    changes,
    selection,
    userEvent: 'input.complete',
    annotations: completion ? pickedCompletion.of(completion) : [],
    scrollIntoView: true,
  });
}

function pick(
  value: string,
  label: string,
  detail?: string,
  section?: NoteSection,
  onPicked?: (view: EditorView) => void,
): Completion {
  return completionReactivates({
    label,
    detail,
    section: section && { name: sectionName(section), rank: section.rank },
    apply: (view, completion, from, to) => {
      writeAndAdvance(view, completion, from, to, value);
      onPicked?.(view);
    },
  });
}

function noteCompletions(
  role: Role,
  notes: readonly SectionedNote[],
  opts: RelationshipCompletionOptions,
): Completion[] {
  const defaultHolderId = opts.defaultHolderId?.() ?? null;
  const currentNoteId = opts.currentNoteId?.() ?? null;
  // No default reputation holder is set yet: alongside the normal pick, the
  // holder blank offers a second row that also makes the note the default —
  // there's no separate dialog, so the list never loses focus.
  const offerDefault = role === 'holder' && !defaultHolderId && Boolean(opts.setDefaultHolder);
  return notes.slice(0, NOTE_LIMIT).flatMap(({ option, section }) => {
    const label = option.label ?? option.path;
    const detail =
      role === 'holder' && option.id === defaultHolderId
        ? t('relationships:editor.defaultHolder')
        : option.id === currentNoteId
          ? t('relationships:editor.thisNote')
          : undefined;
    const plain = pick(noteRoleValue(option.id), label, detail, section ?? undefined);
    if (!offerDefault) return [plain];
    const makeDefault = pick(
      noteRoleValue(option.id),
      t('relationships:editor.useAndMakeDefault', { name: label }),
      undefined,
      section ?? undefined,
      () => {
        void opts.setDefaultHolder?.(option.id);
      },
    );
    return [plain, makeDefault];
  });
}

// ---------------------------------------------------------------------------
// Positions that follow the document while something async is in flight.
// ---------------------------------------------------------------------------

interface TrackedPos {
  /** Current position, or null once the text around it was deleted. */
  pos: number | null;
}

const trackedPositions = new WeakMap<EditorView, Set<TrackedPos>>();

/** Keeps `pos` pointing at the same place through every later edit, until released. */
function trackPos(view: EditorView, pos: number): { current: TrackedPos; release: () => void } {
  const current: TrackedPos = { pos };
  let set = trackedPositions.get(view);
  if (!set) {
    set = new Set();
    trackedPositions.set(view, set);
  }
  set.add(current);
  return { current, release: () => set.delete(current) };
}

const mapTrackedPositions = ViewPlugin.fromClass(
  class {
    update(update: ViewUpdate) {
      if (!update.docChanged) return;
      for (const tracked of trackedPositions.get(update.view) ?? []) {
        if (tracked.pos !== null) {
          tracked.pos = update.changes.mapPos(tracked.pos, -1, MapMode.TrackDel);
        }
      }
    }
  },
);

// ---------------------------------------------------------------------------
// Create rows are only ever picked on purpose.
// ---------------------------------------------------------------------------

const createRows = new WeakSet<Completion>();

/** Editors where the user has moved the list's highlight since it last changed. */
const steered = new WeakSet<EditorView>();

const noteSteering = [
  Prec.highest(
    EditorView.domEventHandlers({
      keydown(event, view) {
        const moves = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown'];
        if (moves.includes(event.key) && completionStatus(view.state) === 'active') {
          steered.add(view);
        }
        return false;
      },
    }),
  ),
  ViewPlugin.fromClass(
    class {
      update(update: ViewUpdate) {
        if (update.docChanged || completionStatus(update.state) !== 'active') {
          steered.delete(update.view);
        }
      }
    },
  ),
];

function createCompletion(
  directive: ParsedDirective,
  query: string,
  mutual: boolean,
  createOption: NonNullable<RelationshipCompletionOptions['createOption']>,
): Completion {
  const label = query.trim();
  const completion: Completion = completionReactivates({
    label: mutual
      ? t('relationships:editor.createSymmetrical', { name: label })
      : t('relationships:editor.create', { name: label }),
    apply: (view, picked, from) => {
      // The host may take a while (it writes the track file); keep hold of
      // this blank's position through any edits made meanwhile.
      const tracked = trackPos(view, from);
      void createOption(directive.trackId, label, mutual).then((created) => {
        tracked.release();
        const pos = tracked.current.pos;
        if (!created || pos === null || !view.dom.isConnected) return;
        const hit = liveSlotAt(view.state, pos);
        // Only write it if the blank is still the one it was created from.
        if (!hit || hit.slot.role !== 'option' || hit.slot.value.trim() !== label) return;
        writeAndAdvance(view, picked, hit.slot.from, hit.slot.to, created.key);
      });
    },
  });
  createRows.add(completion);
  return completion;
}

/**
 * A blank's choices before a Remove's held-tag narrowing, best first, so a
 * key press can tell straight away whether a typed query matches anything at
 * all.
 */
function baseChoices(
  state: EditorState,
  hit: NonNullable<ReturnType<typeof liveSlotAt>>,
  opts: RelationshipCompletionOptions,
): { query: string; choices: PickerOption[] } {
  const { slot, model } = hit;
  const track = model.track;
  const query = displayFor(state, model, slot).kind === 'text' ? slot.value : '';
  if (slot.role === 'holder' || slot.role === 'observer') {
    const choices = matchNoteOptions(opts.noteOptions(), query).map((m) => m.option);
    return { query, choices };
  }
  if (slot.role === 'option' && track?.kind === 'categorical') {
    const all = track.options.map((o) => ({ id: o.key, path: o.label, label: o.label }));
    return { query, choices: rankLabelled(all, query) };
  }
  if (slot.role === 'value' && track?.kind === 'ordinal') {
    const rungs = track.rungs.map((r) => ({ id: r.key, path: r.label, label: r.label }));
    return { query, choices: rankLabelled(rungs, query) };
  }
  return { query, choices: [] };
}

/** What a host lookup needs about the buffer: the directives the editor already parsed, and which one is being edited. */
function bufferContext(state: EditorState, directive: ParsedDirective): TrackUsageQuery {
  return {
    trackId: directive.trackId,
    directives: directivesIn(state),
    excludeOrdinal: directive.ordinal,
  };
}

/**
 * What a Remove keeps of a blank's choices: the held tags, or the observers
 * sharing the tag. `'all'` when the blank isn't narrowed; `'unknown'` when it
 * should be but the host's held tags aren't loaded yet — every choice is
 * listed, but none is picked unless the user moves onto it.
 */
type Narrowing = string[] | 'all' | 'unknown';

function narrowing(
  state: EditorState,
  directive: ParsedDirective,
  role: Role,
  actionKind: ActionKind | undefined,
  opts: RelationshipCompletionOptions,
): Narrowing {
  if (actionKind !== 'remove' || (role !== 'observer' && role !== 'option')) return 'all';
  const holder = noteIdOf(roleValue(directive, 'holder') ?? '');
  if (role === 'observer' && !roleValue(directive, 'option')) return 'all';
  if (!holder || !opts.heldTags) return 'all';

  const byObserver = opts.heldTags({ ...bufferContext(state, directive), holder });
  if (byObserver === null) return 'unknown';

  if (role === 'observer') {
    const option = roleValue(directive, 'option') as string;
    return observersHoldingTag(byObserver, option);
  }
  const observer = noteIdOf(roleValue(directive, 'observer') ?? '');
  return observer ? (byObserver.get(observer) ?? []) : unionHeldTags(byObserver);
}

/** The notes the track already uses, or `null` when unknown (no host callback, or its data isn't loaded yet). */
function trackUsage(
  state: EditorState,
  directive: ParsedDirective,
  opts: RelationshipCompletionOptions,
): NoteUsage | null {
  return opts.trackUsage?.(bufferContext(state, directive)) ?? null;
}

interface BlankChoices {
  result: CompletionResult | null;
  /** The list should be narrowed to held tags but couldn't be yet (see `Narrowing`). */
  unverified: boolean;
}

const NO_CHOICES_AT: BlankChoices = { result: null, unverified: false };

/** The list for the blank at `pos`, best first. */
function blankChoices(state: EditorState, pos: number): BlankChoices {
  const hit = liveSlotAt(state, pos);
  const track = hit?.model.track;
  if (!hit || !track || !roleHasChoices(hit.slot.role, track)) return NO_CHOICES_AT;
  const { directive, slot } = hit;
  const opts = state.facet(directiveSettings).choices;
  const action = track.action(directive.actionKey);
  const { query, choices } = baseChoices(state, hit, opts);
  const keep = narrowing(state, directive, slot.role, action?.kind, opts);
  const narrowed = filterHeldOptions(choices, Array.isArray(keep) ? keep : null);
  const unverified = keep === 'unknown';

  let options: Completion[];
  if (slot.role === 'holder' || slot.role === 'observer') {
    const usage = trackUsage(state, directive, opts);
    const notes = sectionNotes({
      role: slot.role,
      options: narrowed,
      query,
      usage,
      defaultHolderId: opts.defaultHolderId?.() ?? null,
    });
    options = noteCompletions(slot.role, notes, opts);
  } else {
    options = narrowed.map((o) => pick(o.id, o.label ?? o.path));
  }

  if (
    slot.role === 'option' &&
    opts.createOption &&
    allowsCreateOption(action?.kind) &&
    shouldOfferCreateOption(query, narrowed)
  ) {
    options.push(createCompletion(directive, query, false, opts.createOption));
    options.push(createCompletion(directive, query, true, opts.createOption));
  }

  if (options.length === 0) return { result: null, unverified };
  return { result: { from: slot.from, to: slot.to, options, filter: false }, unverified };
}

function completeBlank(context: CompletionContext): CompletionResult | null {
  return blankChoices(context.state, context.pos).result;
}

type LiveSlotHit = NonNullable<ReturnType<typeof liveSlotAt>>;

/** The caret's blank when it has a list, with an empty selection or its whole value selected (as on arriving by Tab). */
function choiceBlankAt(state: EditorState): LiveSlotHit | null {
  const sel = state.selection.main;
  const hit = liveSlotAt(state, sel.head);
  if (!hit || !roleHasChoices(hit.slot.role, hit.model.track)) return null;
  const wholeValue = sel.from === hit.slot.from && sel.to === hit.slot.to;
  return sel.empty || wholeValue ? hit : null;
}

/** Whether a blank holds a pick (a note, tag or level, e.g. a pre-filled default) with nothing typed over it. */
function holdsPick(state: EditorState, hit: LiveSlotHit): boolean {
  return hit.slot.value !== '' && displayFor(state, hit.model, hit.slot).kind !== 'text';
}

/** Keeps a blank's pick and moves on to the next blank, unless the user moved the list's highlight onto another row: that row is picked instead. */
function keepPick(view: EditorView): boolean {
  if (completionStatus(view.state) === 'active' && steered.has(view) && acceptCompletion(view)) {
    return true;
  }
  return moveToAdjacentBlank(view, 1);
}

/**
 * Autocompletion's own Enter (its keymap is registered by MD ahead of this
 * module's) would take the list's highlighted row whatever it is — swapping a
 * blank's pick, or taking a row Tab holds back. So on a choice blank, Enter
 * is handled here first: a typed query, a held pick or a pinned default
 * holder go as with Tab (`acceptTypedQuery`); otherwise Enter takes the
 * highlighted row (Enter accepts what's highlighted, Tab what's typed), but
 * never a row Tab would hold back — a "Create …" row, or any row while a
 * Remove's held tags are unknown — unless the user arrowed to it.
 */
const enterOnChoiceBlank = Prec.highest(
  EditorView.domEventHandlers({
    keydown(event, view) {
      if (
        event.key !== 'Enter' ||
        event.shiftKey ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      ) {
        return false;
      }
      if (acceptTypedQuery(view)) return true;
      // Autocompletion's own Enter must not take a row Tab would hold back.
      const { state } = view;
      if (!choiceBlankAt(state) || completionStatus(state) !== 'active' || steered.has(view)) {
        return false;
      }
      const selected = selectedCompletion(state);
      const heldBack =
        selected !== null &&
        (createRows.has(selected) || blankChoices(state, state.selection.main.head).unverified);
      return heldBack && moveToAdjacentBlank(view, 1);
    },
  }),
);

/**
 * Tab or Enter on a typed query (or an empty holder blank with a pinned
 * default holder) picks a real match without waiting on the popup: the
 * highlighted one when the list is open, otherwise the first row the source
 * would show, computed straight from it in the same keystroke — so typing
 * "spi" and pressing Tab always fills Spire Watch and moves on, however fast
 * it's typed and whatever is typed next. On a blank that already
 * holds a pick, they keep it and move on, even with the list open.
 *
 * Never a "Create …" row unless the user moved the highlight onto it:
 * creating a tag is permanent, so a typo plus Tab or Enter must not do it.
 * Likewise on a Remove whose held tags aren't loaded yet: the list shows
 * every tag, so only a row the user moved onto is taken. When nothing is
 * taken, the caret moves on to the next blank, leaving the typed text (shown
 * as a problem).
 */
const acceptTypedQuery: Command = (view) => {
  const { state } = view;
  const hit = choiceBlankAt(state);
  if (!hit) return false;
  if (holdsPick(state, hit)) return keepPick(view);
  // Typed text arrived at with its whole value selected is left to the keymap.
  const sel = state.selection.main;
  if (!sel.empty) return false;
  const opts = state.facet(directiveSettings).choices;
  const { query, choices } = baseChoices(state, hit, opts);
  // An empty holder blank with a default holder pinned first picks it.
  const pinned =
    hit.slot.value === ''
      ? pinnedDefaultHolder({
          role: hit.slot.role,
          query,
          defaultHolderId: opts.defaultHolderId?.() ?? null,
          options: choices,
        })
      : null;
  if (!pinned && hit.slot.value === '') return false;

  const { result, unverified } = blankChoices(state, sel.head);
  if (completionStatus(state) === 'active') {
    const selected = selectedCompletion(state);
    // A row the user moved onto is always theirs; otherwise never a "Create …"
    // row, and nothing from a list that isn't narrowed as it should be yet.
    const onPurpose = steered.has(view);
    const takes = selected && (onPurpose || (!createRows.has(selected) && !unverified));
    if (takes && acceptCompletion(view)) return true;
  }
  // Nothing matches, or nothing is verified yet: leave the typed text and move
  // on. The key is taken here, so autocompletion's own Enter can't take a row
  // held back above.
  if (choices.length === 0 || unverified) return moveToAdjacentBlank(view, 1);

  const top = result?.options.find((o) => !createRows.has(o));
  if (result && top && typeof top.apply === 'function') {
    top.apply(view, top, result.from, result.to ?? result.from);
    return true;
  }
  return moveToAdjacentBlank(view, 1);
};

/**
 * Offers choices inside relationship directive blanks, read from the
 * `directiveSettings` facet. Registered ahead of the `[[` / `@` link source
 * so a blank always gets its own list.
 */
export const directiveCompletions: Extension = [
  editorAutocompletion,
  Prec.high(completionSources.of(completeBlank)),
  mapTrackedPositions,
  noteSteering,
  enterOnChoiceBlank,
  // Ahead of the directive keymap's own Tab/Enter (which move between blanks).
  Prec.highest(
    keymap.of([
      { key: 'Tab', run: acceptTypedQuery },
      { key: 'Enter', run: acceptTypedQuery },
    ]),
  ),
];
