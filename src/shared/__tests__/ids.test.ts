import { describe, it, expect, vi, afterEach } from 'vitest';
import { generateShortId } from '../ids';

/** Deterministic stand-in for Math.random (mulberry32): the same seed gives the same sequence. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('generateShortId', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should return a string of length 4', () => {
    const id = generateShortId();
    expect(id).toHaveLength(4);
    expect(typeof id).toBe('string');
  });

  it('should only contain alphanumeric characters', () => {
    const regex = /^[a-z0-9]{4}$/;
    for (let i = 0; i < 100; i++) {
      expect(generateShortId()).toMatch(regex);
    }
  });

  it('gives distinct ids across 1000 seeded random draws', () => {
    // There are 36^4 = 1,679,616 possible ids, so 1000 live-random draws have
    // ~0.30 expected colliding pairs (1000² / (2 · 36^4)): some collision in
    // ~26% of runs, and 3 or more (below 998 distinct) in ~0.35%, about 1 run
    // in 280. Seeding the source fixes the draws, so this can't fail by chance.
    // The slack of 2 keeps a reseed or a reworked generator from needing a
    // re-tune, while a constant id, a shrunken alphabet or an ignored position
    // still falls far below 998.
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(1));
    const ids = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      ids.add(generateShortId());
    }
    expect(ids.size).toBeGreaterThanOrEqual(998);
  });

  it('avoids ids in the existing set', () => {
    // Four Math.random() calls produce 'aaaa', the next four 'bbbb'.
    vi.spyOn(Math, 'random')
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0.03)
      .mockReturnValueOnce(0.03)
      .mockReturnValueOnce(0.03)
      .mockReturnValueOnce(0.03);

    const id = generateShortId(new Set(['aaaa']));

    expect(id).toBe('bbbb');
  });

  it('returns the first id when there is no existing set', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    expect(generateShortId()).toBe('aaaa');
  });

  it('throws after bounded retries when every candidate clashes', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0); // always generates 'aaaa'
    expect(() => generateShortId(new Set(['aaaa']))).toThrow();
  });
});
