import { describe, it, expect, afterEach } from 'vitest';
import { EditorState } from '@codemirror/state';
import { installPseudoLocale } from '../../../../shared/i18n/__tests__/pseudo-locale';
import { editorPhrases } from '../editor-phrases';

let restore: (() => Promise<void>) | undefined;

afterEach(async () => {
  await restore?.();
  restore = undefined;
});

function makeState() {
  return EditorState.create({ extensions: [EditorState.phrases.of(editorPhrases())] });
}

describe('editorPhrases', () => {
  it("CodeMirror's built-in UI phrases are translated", async () => {
    restore = await installPseudoLocale();
    const state = makeState();
    expect(state.phrase('Find')).toBe('⟦Find⟧');
    expect(state.phrase('Go to line')).toBe('⟦Go to line⟧');
    expect(state.phrase('replaced $ matches', 3)).toBe('⟦replaced 3 matches⟧');
  });

  it("CodeMirror's built-in UI phrases stay English in English", () => {
    const state = makeState();
    expect(state.phrase('Find')).toBe('Find');
    expect(state.phrase('Go to line')).toBe('Go to line');
    expect(state.phrase('replaced match on line $', 4)).toBe('replaced match on line 4');
  });
});
