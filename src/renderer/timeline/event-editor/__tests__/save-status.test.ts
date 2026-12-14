import { describe, it, expect } from 'vitest';
import { statusAfterEdit, statusAfterSave } from '../domain/save-status';

describe('event editor save status', () => {
  it('an edit marks the event dirty, except while a write is in flight', () => {
    expect(statusAfterEdit('clean')).toBe('dirty');
    expect(statusAfterEdit('saved')).toBe('dirty');
    expect(statusAfterEdit('error')).toBe('dirty');
    expect(statusAfterEdit('saving')).toBe('saving');
  });

  it('a finished save is saved when nothing was edited while it was writing', () => {
    const buffer = { body: '# Battle' };
    expect(statusAfterSave(buffer, buffer)).toBe('saved');
  });

  it('a finished save leaves the event dirty when it was edited while writing', () => {
    expect(statusAfterSave({ body: '# Battle' }, { body: '# Battle' })).toBe('dirty');
  });
});
