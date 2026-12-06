export interface SettingsSection {
  id: string;
  label: string;
}

export const SETTINGS_SECTIONS: SettingsSection[] = [
  { id: 'general', label: 'General' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'theme', label: 'Theme' },
  { id: 'templates', label: 'Templates' },
  { id: 'relationship-tracks', label: 'Relationship tracks' },
  { id: 'keybindings', label: 'Keybindings' },
];
