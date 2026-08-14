// src/design/tokens/spacing.ts

/** 4pt scale. Use these names, never a raw number, so screens stay in rhythm. */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  base: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 40,
} as const;

/**
 * Corners are large and soft, following the reference: cards read as rounded
 * tiles and every button is a full pill. `pill` is the default for anything
 * tappable — a squared-off button looks out of place in this system.
 */
export const radius = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 28,
  pill: 999,
} as const;

/**
 * Minimum tappable height. The platform default is 48; this app uses 56 because
 * it is operated with thumbs, often in a hurry, sometimes by someone older.
 * Nothing interactive may be shorter than `touch.min`.
 */
export const touch = {
  min: 56,
  /** Only for secondary controls inside an already-large row (e.g. a chip). */
  compact: 48,
} as const;

export const hitSlop = { top: 8, bottom: 8, left: 8, right: 8 } as const;

/**
 * Layout caps.
 *
 * The shop runs this on ONE tablet, held in PORTRAIT: 800dp × 1280dp at 320dpi.
 * 720 fills that width with a small gutter — no dead space — while still capping
 * the 1280dp landscape case, where an uncapped primary button becomes a 1200dp
 * bar and a labelled field puts its label and its value half a screen apart.
 * `Screen` applies this.
 */
export const layout = {
  /** Max width of a single column of content. Fills the tablet in portrait. */
  maxContent: 720,
  /** For screens that genuinely use the extra width (tables, side-by-side reports). */
  maxContentWide: 1040,
} as const;

/**
 * Shadow presets. Android needs `elevation`; iOS needs the shadow* triplet.
 *
 * Cards are separated from the canvas by their white fill and radius, not by a
 * heavy shadow — the reference uses almost none. Keep `card` barely-there.
 */
export const shadow = {
  card: {
    shadowColor: '#111113',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  raised: {
    shadowColor: '#0F172A',
    shadowOpacity: 0.1,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  sheet: {
    shadowColor: '#0F172A',
    shadowOpacity: 0.16,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -4 },
    elevation: 12,
  },
} as const;
