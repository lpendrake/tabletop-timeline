import { afterEach, describe, expect, it } from 'vitest';
import { installPseudoLocale } from '../../../shared/i18n/__tests__/pseudo-locale';
import { t } from '../../../shared/i18n';
import { darkPathfinder } from '../dark-pathfinder';
import { lightfinder } from '../lightfinder';

let restore: (() => Promise<void>) | undefined;

describe('Event colour presets', () => {
  afterEach(async () => {
    await restore?.();
    restore = undefined;
  });

  it('Event colour preset names are translated in every core theme', async () => {
    restore = await installPseudoLocale();
    const ids = darkPathfinder.timeline.eventColorPresets.map((p) => p.id);
    expect(lightfinder.timeline.eventColorPresets.map((p) => p.id)).toEqual(ids);
    for (const theme of [darkPathfinder, lightfinder]) {
      for (const preset of theme.timeline.eventColorPresets) {
        expect(t(`events:colours.${preset.id}`)).toMatch(/^⟦.+⟧$/);
      }
    }
  });
});
