// Authoring types
export type {
  TrackId,
  EntityId,
  Role,
  ActionKind,
  ActionSpec,
  BandSpec,
  NumericTrackSpec,
  RungSpec,
  OrdinalTrackSpec,
  OptionSpec,
  CategoricalTrackSpec,
  TrackSpec,
  TrackKind,
} from './spec.js';

// Model types
export type { TrackValue, DeltaOp, RelationshipDelta, Ledger } from './model.js';

// Templates
export type {
  Blank,
  TemplateError,
  TemplateErrorCode,
  TemplateValidationResult,
} from './templates.js';
export { ROLES, isRole, extractBlanks, requiredRoles, validateTemplate } from './templates.js';

// Resolve
export type {
  ResolvedAction,
  ResolvedTrack,
  NumericTrack,
  OrdinalTrack,
  TagTrack,
  SpecError,
  SpecErrorCode,
  SpecValidationResult,
  NumericBandRange,
} from './resolve.js';
export {
  validateTrackSpec,
  validateTrackForSave,
  compileTrack,
  resolveTrackSpec,
  numericBandRanges,
} from './resolve.js';

// Current value
export type { Step, CurrentValueResult, CurrentValueOptions } from './current-value.js';
export {
  compareDeltas,
  startingValue,
  applyDelta,
  currentValue,
  computeValue,
  computeValueFromSorted,
} from './current-value.js';

// System tracks
export {
  SYSTEM_TRACKS,
  SYSTEM_TRACK_IDS,
  getSystemTrack,
  pf2eReputationSpec,
  PF2E_REPUTATION_ID,
  attitudeSpec,
  ATTITUDE_ID,
  relationshipTagsSpec,
  RELATIONSHIP_TAGS_ID,
} from './system/index.js';

// Registry
export type { TrackLibrary, DeletedTrack } from './registry.js';
export {
  resolveTrack,
  listTracks,
  withOptionAdditions,
  deletedTrack,
  deletedTrackNameIn,
  takenTrackIds,
  EMPTY_TRACK_LIBRARY,
} from './registry.js';

// Library edits (the settings editor's only write path)
export type { LibraryEditResult } from './library-edit.js';
export { slugKey, saveTrackInLibrary, deleteTrackFromLibrary, cloneTrack } from './library-edit.js';

// Directives (parsing, serialisation, semantic resolution, readable sentences)
export type {
  RoleToken,
  DirectiveSegment,
  ParsedDirective,
  DirectiveParseError,
  DirectiveEdit,
  DirectiveProblemCode,
  DirectiveProblem,
  InterpretedDirective,
  InterpretContext,
  ReadablePart,
  ReadableContext,
  TrackValueValidation,
  ValueValidation,
  ValueValidationCode,
} from './directives/index.js';
export {
  parseDirectives,
  roleValue,
  isUnfinished,
  missingRoles,
  noteIdOf,
  noteRoleValue,
  serialiseDirective,
  serialiseTemplate,
  setRoleValueChange,
  sanitiseValue,
  interpretDirective,
  allowedActions,
  readableParts,
  knownValueLabel,
  promptFor,
  noteDefaultReason,
  validateRoleValue,
  validateTrackValue,
  STRICT_DECIMAL_RE,
} from './directives/index.js';

// IPC contract types (shared shape between main and renderer)
export type {
  InvalidDirectiveEntry,
  AddOptionResult,
  RelationshipDefaults,
  RelationshipDefaultKey,
} from './ipc-types.js';
export { EMPTY_RELATIONSHIP_DEFAULTS } from './ipc-types.js';

// Per-file delta derivation (shared by the store and the renderer's Remove picker)
export type {
  FileToInterpret,
  DeriveFileDeltasContext,
  FileDeltas,
  LedgerKeyTriple,
} from './derive-file-deltas.js';
export {
  deltasForDirectives,
  deltasForFile,
  ledgerKey,
  splitLedgerKey,
} from './derive-file-deltas.js';

// Undated-Set conflict detection (shared by the main store and the editor)
export type {
  UndatedSetKey,
  BufferUndatedSet,
  ExternalUndatedSet,
  SetConflict,
} from './set-conflicts.js';
export {
  undatedSetGroupKey,
  conflictingGroups,
  findSetConflicts,
  setConflictMessage,
} from './set-conflicts.js';
