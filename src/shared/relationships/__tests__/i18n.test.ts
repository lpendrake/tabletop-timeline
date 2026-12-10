import { afterEach, describe, expect, it } from 'vitest';
import { installPseudoLocale } from '../../i18n/__tests__/pseudo-locale.js';
import {
  attitudeSpec,
  interpretDirective,
  noteDefaultReason,
  parseDirectives,
  promptFor,
  pf2eReputationSpec,
  readableParts,
  relationshipTagsSpec,
  resolveTrackSpec,
  serialiseTemplate,
  validateRoleValue,
} from '../index.js';

const pf2eReputation = resolveTrackSpec(pf2eReputationSpec);
const attitude = resolveTrackSpec(attitudeSpec);
const relationshipTags = resolveTrackSpec(relationshipTagsSpec);

function resolveTrack(id: string) {
  return [pf2eReputation, attitude, relationshipTags].find((track) => track.id === id) ?? null;
}

let restore: (() => Promise<void>) | null = null;
afterEach(async () => {
  await restore?.();
  restore = null;
});

function deletedTrackName(id: string) {
  return id === 'gone' ? 'Old Track' : null;
}

function problemsOf(source: string, undated = false): string[] {
  const { directives } = parseDirectives(source);
  const result = interpretDirective(directives[0], { resolveTrack, deletedTrackName, undated });
  return result.status === 'ok' ? [] : result.problems.map((p) => p.message);
}

describe('relationship engine messages', () => {
  it('Directive problem messages are written in the current language', async () => {
    restore = await installPseudoLocale();

    const parseErrors = [
      parseDirectives('{{rp01.change }}').errors,
      parseDirectives('{{rp01.change {amount:1}').errors,
      parseDirectives('{{rp01.change {foo:1}}}').errors,
      parseDirectives('{{rp01.change {amount:1}{amount:2}}}').errors,
    ].flat();
    expect(parseErrors.length).toBeGreaterThanOrEqual(3);
    for (const error of parseErrors) expect(error.message).toMatch(/^⟦.*⟧$/);

    const interpretProblems = [
      problemsOf('{{zzzz.change {amount:1}}}'),
      problemsOf('{{gone.change {amount:1}}}'),
      problemsOf('{{rp01.zzz {amount:1}}}'),
      problemsOf('{{rp01.change {holder:[[a1b2]]} {observer:[[c3d4]]} {amount:0} {reason:}}}'),
      problemsOf(
        '{{rp01.change {amount:1} {holder:[[a1b2]]} {observer:[[c3d4]]} {reason:}}}',
        true,
      ),
      problemsOf('{{at01.set {holder:[[a1b2]]} {observer:[[c3d4]]} {value:nope} {reason:}}}'),
      problemsOf('{{tg01.gains {holder:[[a1b2]]} {observer:[[c3d4]]} {option:nope} {reason:}}}'),
    ].flat();
    expect(interpretProblems.length).toBeGreaterThanOrEqual(7);
    for (const message of interpretProblems) expect(message).toMatch(/^⟦.*⟧$/);

    const validation = validateRoleValue('amount', 'abc', pf2eReputation);
    expect(validation.ok).toBe(false);
    if (!validation.ok) expect(validation.message).toBe('⟦"abc" is not a number⟧');
  });

  it('Readable directive text translates its wording but keeps track and holder names as written', async () => {
    restore = await installPseudoLocale();
    const source =
      '{{rp01.change Rep change: {amount:2} {observer:[[c3d4]]} for {holder:[[a1b2]]} — {reason:}}}';
    const { directives } = parseDirectives(source);
    const parts = readableParts(directives[0], {
      track: pf2eReputation,
      labelForNote: (id) => (id === 'a1b2' ? 'Zara' : 'Anna'),
      defaultReason: noteDefaultReason(),
    });
    const values = parts.flatMap((part) => (part.kind === 'value' ? [part.display] : []));
    expect(values).toEqual(['+2', 'Anna', 'Zara', '⟦Unspecified⟧']);

    // A blank without its own prompt asks to choose the role; a template prompt is written by the track.
    expect(promptFor('holder', '{holder}')).toBe('⟦choose ⟦holder⟧⟧');
    expect(promptFor('amount', '{amount:Reputation change}')).toBe('Reputation change');
  });

  it('Directive templates written into notes stay English in any language', async () => {
    restore = await installPseudoLocale();
    const action = pf2eReputation.actions[0];
    const text = serialiseTemplate(pf2eReputation.id, action.key, action.template, {
      amount: '2',
    });
    expect(text).not.toContain('⟦');
    expect(text.startsWith(`{{${pf2eReputation.id}.${action.key} `)).toBe(true);
  });
});
