import type {
  AddOptionResult,
  ExternalUndatedSet,
  InvalidDirectiveEntry,
  LibraryEditResult,
  Ledger,
  ParsedDirective,
  RelationshipDefaultKey,
  RelationshipDefaults,
  TrackLibrary,
  TrackSpec,
} from '../../shared/relationships';

/**
 * Renderer-side IO port for relationship data. Thin typed wrappers over
 * `window.fsApi` — React code must go through this, never `window.fsApi`
 * directly. Values (current worth, formatted display, step traces) are
 * computed by the renderer from these raw ledgers/tracks, never over IPC.
 */
export const relationshipsData = {
  async getAllLedgers(): Promise<Ledger[]> {
    return window.fsApi.getAllRelationshipLedgers();
  },

  async getTracks(): Promise<TrackLibrary> {
    return window.fsApi.getRelationshipTracks();
  },

  async addOption(
    trackId: string,
    input: { label: string; mutual: boolean },
  ): Promise<AddOptionResult> {
    return window.fsApi.addRelationshipOption(trackId, input);
  },

  async saveTrack(spec: TrackSpec): Promise<LibraryEditResult> {
    return window.fsApi.saveRelationshipTrack(spec);
  },

  async deleteTrack(id: string): Promise<LibraryEditResult> {
    return window.fsApi.deleteRelationshipTrack(id);
  },

  async countCampaignsUsingTrack(id: string): Promise<number> {
    return window.fsApi.countCampaignsUsingRelationshipTrack(id);
  },

  async getDisabledTracks(): Promise<string[]> {
    return window.fsApi.getDisabledRelationshipTracks();
  },

  async setTrackEnabled(id: string, enabled: boolean): Promise<void> {
    await window.fsApi.setRelationshipTrackEnabled(id, enabled);
  },

  async getInvalid(): Promise<InvalidDirectiveEntry[]> {
    return window.fsApi.getInvalidRelationshipDirectives();
  },

  async getTitles(): Promise<Record<string, string>> {
    return window.fsApi.getRelationshipTitles();
  },

  async getUndatedSets(): Promise<ExternalUndatedSet[]> {
    return window.fsApi.getUndatedRelationshipSets();
  },

  async getDirectives(
    paths: string[],
  ): Promise<Array<{ path: string; title?: string; directives: ParsedDirective[] }>> {
    return window.fsApi.getRelationshipDirectives(paths);
  },

  async getDefaults(): Promise<RelationshipDefaults> {
    return window.fsApi.getRelationshipDefaults();
  },

  /** Sets one of this campaign's defaults for new directives; null clears it. */
  async setDefault(key: RelationshipDefaultKey, value: string | null): Promise<void> {
    await window.fsApi.setRelationshipDefault(key, value);
  },

  onChanged(callback: (data: { paths: string[] }) => void): () => void {
    return window.fsApi.onRelationshipsChanged(callback);
  },

  onLibraryChanged(callback: () => void): () => void {
    return window.fsApi.onRelationshipLibraryChanged(callback);
  },

  onDisabledTracksChanged(callback: (ids: string[]) => void): () => void {
    return window.fsApi.onDisabledRelationshipTracksChanged(callback);
  },

  onDefaultsChanged(callback: (defaults: RelationshipDefaults) => void): () => void {
    return window.fsApi.onRelationshipDefaultsChanged(callback);
  },
};
