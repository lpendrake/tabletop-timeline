import { describe, it, expect } from 'vitest';
import { SETTINGS_SECTIONS } from '../settings-sections';

describe('SETTINGS_SECTIONS', () => {
  it('contains exactly six sections in order', () => {
    expect(SETTINGS_SECTIONS).toHaveLength(6);
  });

  it('has General as the first section', () => {
    expect(SETTINGS_SECTIONS[0]).toEqual({ id: 'general', label: 'General' });
  });

  it('has Timeline as the second section', () => {
    expect(SETTINGS_SECTIONS[1]).toEqual({ id: 'timeline', label: 'Timeline' });
  });

  it('has Theme as the third section', () => {
    expect(SETTINGS_SECTIONS[2]).toEqual({ id: 'theme', label: 'Theme' });
  });

  it('has Templates as the fourth section', () => {
    expect(SETTINGS_SECTIONS[3]).toEqual({ id: 'templates', label: 'Templates' });
  });

  it('has Relationship tracks as the fifth section', () => {
    expect(SETTINGS_SECTIONS[4]).toEqual({
      id: 'relationship-tracks',
      label: 'Relationship tracks',
    });
  });

  it('has Keybindings as the sixth section', () => {
    expect(SETTINGS_SECTIONS[5]).toEqual({ id: 'keybindings', label: 'Keybindings' });
  });
});
