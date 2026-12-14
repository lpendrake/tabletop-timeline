import { describe, it, expect } from 'vitest';
import { prefilledValues } from '../directive-defaults';
import { resolveTrackSpec, type RelationshipDefaults } from '../../../../shared/relationships';
import {
  attitudeSpec,
  pf2eReputationSpec,
  relationshipTagsSpec,
} from '../../../../shared/relationships/system/index';

const PARTY = 'pa01';
const GUILD = 'sg01';
const NOTES = new Set([PARTY, GUILD]);
const ALL: RelationshipDefaults = { holder: PARTY, observer: GUILD, value: '1' };

function prefill(
  spec: typeof pf2eReputationSpec | typeof attitudeSpec | typeof relationshipTagsSpec,
  actionKey: string,
  defaults: RelationshipDefaults = ALL,
  noteIds: ReadonlySet<string> = NOTES,
) {
  const track = resolveTrackSpec(spec);
  const action = track.action(actionKey)!;
  return prefilledValues({ track, action, defaults, noteIds });
}

describe('prefilledValues (pure)', () => {
  it('fills holder and observer with links to the default notes, and the value into an amount blank', () => {
    expect(prefill(pf2eReputationSpec, 'change')).toEqual({
      holder: `[[${PARTY}]]`,
      observer: `[[${GUILD}]]`,
      amount: '1',
    });
  });

  it('fills the value into a numeric Set value blank', () => {
    expect(prefill(pf2eReputationSpec, 'set')).toEqual({
      holder: `[[${PARTY}]]`,
      observer: `[[${GUILD}]]`,
      value: '1',
    });
  });

  it('leaves a value blank empty when the default is not valid there', () => {
    // 1 is a whole number of steps for an Attitude shift, but no Attitude level.
    expect(prefill(attitudeSpec, 'shift').amount).toBe('1');
    expect(prefill(attitudeSpec, 'set')).toEqual({
      holder: `[[${PARTY}]]`,
      observer: `[[${GUILD}]]`,
    });
    // Out of PF2E Reputation's -50…50 range.
    expect(prefill(pf2eReputationSpec, 'set', { ...ALL, value: '80' }).value).toBeUndefined();
    // A zero change is no change.
    expect(prefill(pf2eReputationSpec, 'change', { ...ALL, value: '0' }).amount).toBeUndefined();
    expect(prefill(pf2eReputationSpec, 'change', { ...ALL, value: 'lots' }).amount).toBeUndefined();
  });

  it('fills an ordinal Set when the default is one of its levels', () => {
    expect(prefill(attitudeSpec, 'set', { ...ALL, value: 'friendly' }).value).toBe('friendly');
  });

  it("matches an ordinal level by key or label in any case, and writes the level's key", () => {
    for (const value of ['Friendly', 'FRIENDLY', ' friendly ']) {
      expect(prefill(attitudeSpec, 'set', { ...ALL, value }).value).toBe('friendly');
    }
    // A custom ordinal whose labels differ from their keys.
    const standing = {
      ...attitudeSpec,
      id: 'or01',
      initial: 'neutral',
      rungs: [
        { key: 'neutral', label: 'Neutral' },
        { key: 'ally', label: 'Sworn Ally' },
      ],
    };
    expect(prefill(standing, 'set', { ...ALL, value: 'sworn ally' }).value).toBe('ally');
    expect(prefill(standing, 'set', { ...ALL, value: 'ALLY' }).value).toBe('ally');
    expect(prefill(standing, 'set', { ...ALL, value: 'Best friends' }).value).toBeUndefined();
  });

  it('skips a default note that no longer exists', () => {
    expect(prefill(pf2eReputationSpec, 'change', ALL, new Set([GUILD]))).toEqual({
      observer: `[[${GUILD}]]`,
      amount: '1',
    });
  });

  it('fills nothing with no defaults set, and never an option or reason blank', () => {
    const none = { holder: null, observer: null, value: null };
    expect(prefill(pf2eReputationSpec, 'change', none)).toEqual({});
    expect(prefill(relationshipTagsSpec, 'gains', { ...ALL, value: 'ally' })).toEqual({
      holder: `[[${PARTY}]]`,
      observer: `[[${GUILD}]]`,
    });
  });
});
