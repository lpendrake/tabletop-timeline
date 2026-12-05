import { describe, it, expect } from 'vitest';
import { resolveInitialCursor } from '../domain/initial-cursor';
import type { EditorMode } from '../domain';

describe('resolveInitialCursor', () => {
  it('with no initialCursor returns bodyLength', () => {
    const mode: EditorMode = { sessionId: 1, filename: 'event.md' };
    expect(resolveInitialCursor(mode, 42)).toBe(42);
  });

  it('with explicit initialCursor of 0 returns 0', () => {
    const mode: EditorMode = { sessionId: 1, filename: 'event.md', initialCursor: 0 };
    expect(resolveInitialCursor(mode, 42)).toBe(0);
  });

  it('with explicit positive initialCursor returns it', () => {
    const mode: EditorMode = { sessionId: 1, filename: 'event.md', initialCursor: 7 };
    expect(resolveInitialCursor(mode, 42)).toBe(7);
  });
});
