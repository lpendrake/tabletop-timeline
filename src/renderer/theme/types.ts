/**
 * One colour per weekday index (0 = first weekday in the calendar's week, N-1 = last).
 * The array length must equal the calendar's weekLength().
 */
export type WeekdayColors = string[];

export interface KindColors {
  pc: string;
  npc: string;
  location: string;
  faction: string;
  plot: string;
  rule: string;
  session: string;
  misc: string;
}

/** Stable ids of the event colour presets; the editor shows the label `events:colours.<id>`. */
export type ColorPresetId =
  | 'default'
  | 'crimson'
  | 'amber'
  | 'gold'
  | 'forest'
  | 'teal'
  | 'blue'
  | 'indigo'
  | 'violet'
  | 'rose'
  | 'slate'
  | 'custom';

export interface ColorPreset {
  id: ColorPresetId;
  value: string;
}

export interface Theme {
  name: string;

  chrome: {
    background: string;
    surface: string;
    panel: string;
    panelAccent: string;
    textPrimary: string;
    textSecondary: string;
    textMuted: string;
    accentGold: string;
    accentWarm: string;
    accent: string;
    link: string;
    border: string;
    borderStrong: string;
    danger: string;
    dangerHover: string;
    dottedFuture: string;
    warning: string;
  };

  timeline: {
    days: WeekdayColors;
    sessions: string[];
    eventColorPresets: ColorPreset[];
  };

  notes: {
    kinds: KindColors;
    savedIndicator: string;
    errorToast: string;
  };

  editor: {
    foldPlaceholder: string;
    invalid: string;
    selection: string;
    directiveBackground: string;
    directiveBorder: string;
    directiveHover: string;
    directiveValueHighlight: string;
  };

  bootstrap: {
    bg: string;
    text: string;
    textMuted: string;
    textDim: string;
    cardBg: string;
    cardBorder: string;
    hoverBorder: string;
    dimLabel: string;
    primary: string;
    primaryActive: string;
    success: string;
    successLight: string;
    warning: string;
    danger: string;
    codeBackground: string;
    codeText: string;
    codeBorder: string;
  };

  relationships: {
    rowHover: string;
    dropIndicator: string;
    scaleNegative: string;
    scaleNeutral: string;
    scalePositive: string;
  };
}

export type DeepPartial<T> = {
  [P in keyof T]?: T[P] extends object ? DeepPartial<T[P]> : T[P];
};
