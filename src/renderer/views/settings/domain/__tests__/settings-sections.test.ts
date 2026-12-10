import { describe, it, expect } from 'vitest';
import { SETTINGS_SECTIONS } from '../settings-sections';

describe('SETTINGS_SECTIONS', () => {
  it('lists the six section ids in display order', () => {
    expect([...SETTINGS_SECTIONS]).toEqual([
      'general',
      'timeline',
      'theme',
      'templates',
      'relationship-tracks',
      'keybindings',
    ]);
  });
});
