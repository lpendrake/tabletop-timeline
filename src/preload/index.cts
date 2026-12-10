import { contextBridge, ipcRenderer } from 'electron';
import type { RelationshipDefaultKey } from '../shared/relationships/ipc-types.js' with { 'resolution-mode': 'import' };

contextBridge.exposeInMainWorld('fsApi', {
  // Settings & Directory Selection
  getRootDir: () => ipcRenderer.invoke('settings:getRootDir'),
  setRootDir: (path: string) => ipcRenderer.invoke('settings:setRootDir', path),
  getLanguage: () => ipcRenderer.invoke('settings:getLanguage'),
  setLanguage: (lng: string) => ipcRenderer.invoke('settings:setLanguage', lng),
  selectDirectory: () => ipcRenderer.invoke('dialog:selectDirectory'),
  selectFile: () => ipcRenderer.invoke('dialog:selectFile'),

  // Campaign Management
  scanCampaigns: (rootDir: string) => ipcRenderer.invoke('campaign:scan', rootDir),
  createCampaign: (rootDir: string, name: string, description: string) =>
    ipcRenderer.invoke('campaign:create', rootDir, name, description),
  openCampaign: (path: string) => ipcRenderer.invoke('campaign:open', path),
  closeCampaign: () => ipcRenderer.invoke('campaign:close'),
  
  // File System
  mkdir: (dirPath: string) => ipcRenderer.invoke('fs:mkdir', dirPath),
  readDir: (dirPath: string) => ipcRenderer.invoke('fs:readDir', dirPath),
  read: (filePath: string) => ipcRenderer.invoke('fs:read', filePath),
  write: (filePath: string, content: string) => ipcRenderer.invoke('fs:write', filePath, content),
  writeNew: (filePath: string, content: string) =>
    ipcRenderer.invoke('fs:writeNew', filePath, content),
  writeBuffer: (filePath: string, buffer: Uint8Array) => ipcRenderer.invoke('fs:writeBuffer', filePath, buffer),
  delete: (filePath: string) => ipcRenderer.invoke('fs:delete', filePath),
  trash: (filePath: string) => ipcRenderer.invoke('fs:trash', filePath),
  rename: (oldPath: string, newPath: string) => ipcRenderer.invoke('fs:rename', oldPath, newPath),

  // Notes
  buildIndex: (campaignPath: string) => ipcRenderer.invoke('entity:buildIndex', campaignPath),
  ensureDirs: (notesDir: string) => ipcRenderer.invoke('notes:ensureDirs', notesDir),
  getEntityIndex: () => ipcRenderer.invoke('entity:getAll'),
  updateEntityLabelOverride: (id: string, target: 'tagLabel' | 'linkLabel', value: string | null) =>
    ipcRenderer.invoke('entity:updateLabelOverride', id, target, value),

  // Watcher
  onFileChange: (callback: (data: { event: string; path: string }) => void) => {
    const listener = (_event: unknown, data: { event: string; path: string }) => callback(data);
    ipcRenderer.on('fs:changed', listener);
    return () => ipcRenderer.removeListener('fs:changed', listener);
  },

  onEntityDelta: (callback: (delta: unknown) => void) => {
    const listener = (_event: unknown, delta: unknown) => callback(delta);
    ipcRenderer.on('entity:indexDelta', listener);
    return () => ipcRenderer.removeListener('entity:indexDelta', listener);
  },

  // Timeline
  timelineListEvents: (campaignPath: string) =>
    ipcRenderer.invoke('timeline:listEvents', campaignPath),
  timelineGetEvent: (campaignPath: string, filename: string) =>
    ipcRenderer.invoke('timeline:getEvent', campaignPath, filename),
  timelineCreateEvent: (
    campaignPath: string,
    filename: string,
    frontmatter: unknown,
    body: string,
  ) => ipcRenderer.invoke('timeline:createEvent', campaignPath, filename, frontmatter, body),
  timelineUpdateEvent: (
    campaignPath: string,
    filename: string,
    frontmatter: unknown,
    body: string,
    ifUnmodifiedSince: string,
    desiredFilename?: string,
  ) =>
    ipcRenderer.invoke(
      'timeline:updateEvent',
      campaignPath,
      filename,
      frontmatter,
      body,
      ifUnmodifiedSince,
      desiredFilename,
    ),
  timelineDeleteEvent: (campaignPath: string, filename: string, ifUnmodifiedSince: string) =>
    ipcRenderer.invoke('timeline:deleteEvent', campaignPath, filename, ifUnmodifiedSince),
  timelineGetSessions: (campaignPath: string) =>
    ipcRenderer.invoke('timeline:getSessions', campaignPath),
  timelinePutSessions: (campaignPath: string, sessions: unknown) =>
    ipcRenderer.invoke('timeline:putSessions', campaignPath, sessions),
  timelineGetState: (campaignPath: string) =>
    ipcRenderer.invoke('timeline:getState', campaignPath),
  timelinePutState: (campaignPath: string, state: unknown) =>
    ipcRenderer.invoke('timeline:putState', campaignPath, state),
  timelineGetTags: (campaignPath: string) =>
    ipcRenderer.invoke('timeline:getTags', campaignPath),

  templateRead: (campaignPath: string, name: string) =>
    ipcRenderer.invoke('template:read', campaignPath, name),

  openExternal: (url: string) => ipcRenderer.invoke('shell:openExternal', url),
  showItemInFolder: (path: string) => ipcRenderer.invoke('shell:showItemInFolder', path),

  // App
  getAppVersion: () => ipcRenderer.invoke('app:getVersion'),
  installUpdate: () => ipcRenderer.invoke('app:installUpdate'),
  onUpdateAvailable: (callback: (update: unknown) => void) => {
    const listener = (_e: unknown, info: unknown) => callback(info);
    ipcRenderer.on('app:updateAvailable', listener);
    return () => ipcRenderer.removeListener('app:updateAvailable', listener);
  },

  // Campaign Loading
  onLoadProgress: (callback: (data: { percentage: number; taskName: string }) => void) => {
    const listener = (_event: unknown, data: { percentage: number; taskName: string }) =>
      callback(data);
    ipcRenderer.on('campaign:loadProgress', listener);
    return () => ipcRenderer.removeListener('campaign:loadProgress', listener);
  },

  onLoadComplete: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('campaign:loadComplete', listener);
    return () => ipcRenderer.removeListener('campaign:loadComplete', listener);
  },

  onLoadError: (callback: (data: { message: string }) => void) => {
    const listener = (_event: unknown, data: { message: string }) => callback(data);
    ipcRenderer.on('campaign:loadError', listener);
    return () => ipcRenderer.removeListener('campaign:loadError', listener);
  },

  // Theme Settings
  getWorkspaceDefaultTheme: (rootDir: string) =>
    ipcRenderer.invoke('themeSettings:getWorkspaceDefault', rootDir),
  setWorkspaceDefaultTheme: (rootDir: string, themeId: string) =>
    ipcRenderer.invoke('themeSettings:setWorkspaceDefault', rootDir, themeId),
  getCampaignTheme: (campaignPath: string) =>
    ipcRenderer.invoke('themeSettings:getCampaign', campaignPath),
  setCampaignTheme: (campaignPath: string, themeId: string | null) =>
    ipcRenderer.invoke('themeSettings:setCampaign', campaignPath, themeId),
  getCampaignThemeOverrides: (campaignPaths: string[]) =>
    ipcRenderer.invoke('themeSettings:getCampaignOverrides', campaignPaths),

  // Default View Settings
  getCampaignDefaultView: (campaignPath: string) =>
    ipcRenderer.invoke('defaultViewSettings:getCampaign', campaignPath),
  setCampaignDefaultView: (campaignPath: string, view: string | null) =>
    ipcRenderer.invoke('defaultViewSettings:setCampaign', campaignPath, view),

  // Notes Sidebar Settings
  getCampaignOpenNoteFolders: (campaignPath: string) =>
    ipcRenderer.invoke('notesSidebarSettings:getOpenFolders', campaignPath),
  setCampaignOpenNoteFolders: (campaignPath: string, keys: string[]) =>
    ipcRenderer.invoke('notesSidebarSettings:setOpenFolders', campaignPath, keys),

  // Calendar Settings
  getCampaignCalendarId: () => ipcRenderer.invoke('calendar:getCampaignId'),
  setCampaignCalendarId: (calendarId: string | null) =>
    ipcRenderer.invoke('calendar:setCampaignId', calendarId),
  listCustomCalendars: (rootDir: string) => ipcRenderer.invoke('calendar:listCustom', rootDir),
  saveCustomCalendar: (rootDir: string, spec: unknown) =>
    ipcRenderer.invoke('calendar:saveCustom', rootDir, spec),
  deleteCustomCalendar: (rootDir: string, id: string) =>
    ipcRenderer.invoke('calendar:deleteCustom', rootDir, id),
  listSystemCalendars: () => ipcRenderer.invoke('calendar:listSystem'),

  // Relationships
  getAllRelationshipLedgers: () => ipcRenderer.invoke('relationships:getAllLedgers'),
  getRelationshipTracks: () => ipcRenderer.invoke('relationships:getTracks'),
  addRelationshipOption: (trackId: string, input: { label: string; mutual: boolean }) =>
    ipcRenderer.invoke('relationships:addOption', trackId, input),
  saveRelationshipTrack: (spec: unknown) => ipcRenderer.invoke('relationships:saveTrack', spec),
  deleteRelationshipTrack: (id: string) => ipcRenderer.invoke('relationships:deleteTrack', id),
  countCampaignsUsingRelationshipTrack: (id: string) =>
    ipcRenderer.invoke('relationships:countCampaignsUsingTrack', id),
  getDisabledRelationshipTracks: () => ipcRenderer.invoke('relationships:getDisabledTracks'),
  setRelationshipTrackEnabled: (id: string, enabled: boolean) =>
    ipcRenderer.invoke('relationships:setTrackEnabled', id, enabled),
  onDisabledRelationshipTracksChanged: (callback: (ids: string[]) => void) => {
    const listener = (_event: unknown, ids: string[]) => callback(ids);
    ipcRenderer.on('relationships:disabledTracksChanged', listener);
    return () => ipcRenderer.removeListener('relationships:disabledTracksChanged', listener);
  },
  getInvalidRelationshipDirectives: () => ipcRenderer.invoke('relationships:getInvalid'),
  getRelationshipTitles: () => ipcRenderer.invoke('relationships:getTitles'),
  getUndatedRelationshipSets: () => ipcRenderer.invoke('relationships:getUndatedSets'),
  getRelationshipDirectives: (paths: string[]) =>
    ipcRenderer.invoke('relationships:getDirectives', paths),
  getRelationshipDefaults: () => ipcRenderer.invoke('relationships:getDefaults'),
  setRelationshipDefault: (key: RelationshipDefaultKey, value: string | null) =>
    ipcRenderer.invoke('relationships:setDefault', key, value),
  onRelationshipsChanged: (callback: (data: { paths: string[] }) => void) => {
    const listener = (_event: unknown, data: { paths: string[] }) => callback(data);
    ipcRenderer.on('relationships:changed', listener);
    return () => ipcRenderer.removeListener('relationships:changed', listener);
  },
  onRelationshipLibraryChanged: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('relationships:libraryChanged', listener);
    return () => ipcRenderer.removeListener('relationships:libraryChanged', listener);
  },
  onRelationshipDefaultsChanged: (callback: (defaults: unknown) => void) => {
    const listener = (_event: unknown, defaults: unknown) => callback(defaults);
    ipcRenderer.on('relationships:defaultsChanged', listener);
    return () => ipcRenderer.removeListener('relationships:defaultsChanged', listener);
  },
});
