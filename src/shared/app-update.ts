/** How an available update gets onto the user's machine. */
export type UpdateInstall = { kind: 'in-app' } | { kind: 'release-page'; url: string };

/** What the main process tells the renderer when a newer version exists. */
export interface AvailableUpdate {
  version: string;
  releaseNotes: string;
  install: UpdateInstall;
}
