// src/design/tokens/colors.ts
//
// The app's only palette. Modelled on the fintech reference the user picked.
//
// The idea that makes this palette work is the SPLIT between two "strong"
// colours, which is what the reference does and what a single-accent system
// cannot express:
//
//   · ink    (near-black) — things you ACT on. Primary buttons, selected pills.
//   · accent (indigo)     — things you READ. Charts, progress, emphasis figures.
//
// So the Save button is black and the progress bar is indigo, and neither
// competes with the other. Money keeps its own semantics: green in, red out.
//
// Everything sits on a near-white canvas with pure-white cards — high contrast,
// which is what keeps it legible on a tablet in daylight.

/**
 * Frosted surfaces — the navigation bar and the floating More options.
 *
 * There is no real background blur here: it needs a native module, Android's
 * implementation shimmers while a list scrolls behind it, and the effect is
 * carried mostly by the layering anyway. What sells glass is three things
 * together — a translucent fill that lets what is behind show through, a bright
 * hairline along the TOP edge where light would catch, and a shadow underneath
 * proving the panel is off the page.
 *
 * The fill is deliberately warm-white rather than grey: over the near-white
 * canvas a grey tint reads as a disabled panel, not as glass.
 */
export const glass = {
  /**
   * Translucent enough to reveal content, opaque enough to keep labels legible.
   *
   * With no blur behind it this is the only thing separating a tab label from
   * whatever text happens to scroll under it, so it cannot go much thinner than
   * this before "Dashboard" starts fighting a row of rupee figures.
   */
  fill: 'rgba(255,255,255,0.62)',
  /** Light catching the top edge. */
  highlight: 'rgba(255,255,255,0.95)',
  /** The pane's own edge, barely there. */
  edge: 'rgba(17,17,19,0.07)',
  /** Pressed state for a control drawn on glass. Denser, so the press reads. */
  pressed: 'rgba(236,236,234,0.88)',
} as const;

export const palette = {
  // ── Primary: indigo, for anything live ──────────────────────────────────────
  //
  // ⚠️ This used to be ink `#111113`, under a split where ink meant "things you
  // ACT on" and the accent meant "things you READ". That split is retired. It
  // stopped holding the moment the raised New Bill button and the focused tab
  // labels went indigo — the two most action-shaped controls in the app were
  // then the accent colour, which left every ink control (the mode chips, the
  // Own/Hired toggle, Add item) looking like a leftover of an older theme.
  //
  // So primary and accent are now the SAME hue, on purpose. `primary` stays a
  // separate token rather than being deleted because the two still mean
  // different things — a filled control versus an emphasised figure — and
  // separating them again later is a one-line change here rather than an edit to
  // every call site.
  //
  // What tells a control from a figure now is SHAPE, not colour: everything
  // tappable is a full pill, and nothing you merely read is.
  //
  // `text` is a different token (#111113), so body copy stays ink.
  /** Filled buttons and selected pills. White on it is 8.6:1. */
  primary: '#3D2FE3',
  primaryPressed: '#3226C4',
  /** Tinted fill for a selected-but-quiet control. */
  primarySoft: '#ECEAFD',
  primarySoftBorder: '#D5D0FA',
  onPrimarySoft: '#2A1FB0',
  onPrimary: '#FFFFFF',

  // ── Accent: the same indigo, for figures rather than controls ───────────────
  /** Electric indigo. Charts, progress fills, emphasis percentages, links. */
  accent: '#3D2FE3',
  accentPressed: '#3226C4',
  accentSoft: '#ECEAFD',
  accentSoftBorder: '#D5D0FA',
  onAccentSoft: '#2A1FB0',

  // ── Money semantics ─────────────────────────────────────────────────────────
  /** Paid / received / in. */
  success: '#0B7A54',
  successSoft: '#E3F4EC',
  /** Due / owed / out / destructive. */
  danger: '#D0342C',
  dangerSoft: '#FBEAE9',
  /**
   * Pending / partial. Reuses the accent rather than adding a fourth hue — these
   * states always carry a word ("Partial"), so colour need not carry it alone.
   */
  warning: '#3D2FE3',
  warningSoft: '#ECEAFD',

  // ── Neutrals ────────────────────────────────────────────────────────────────
  /** Page canvas. Very light warm grey, so white cards lift off it. */
  background: '#F4F4F2',
  /** Cards, inputs, sticky footers. */
  surface: '#FFFFFF',
  /** A recessed block inside a card: segmented tracks, input wells, sub-panels. */
  surfaceSunken: '#F0F0EE',
  border: '#E6E6E3',
  borderStrong: '#CFCFCA',

  text: '#111113',
  textSecondary: '#5B5B60',
  /** Lightest text permitted (4.8:1). Anything lighter fails contrast — do not add one. */
  textMuted: '#71717A',
  textInverse: '#FFFFFF',

  disabledSurface: '#EAEAE7',
  disabledText: '#9B9BA1',

  overlay: 'rgba(17, 17, 19, 0.45)',

  /** Brand colours of outside services, used only for their own buttons. */
  whatsapp: '#25D366',
} as const;

/**
 * Categorical series colours for Reports. Led by the accent, then hues chosen to
 * stay apart for the most common form of colour-blindness. Charts must still
 * label their series — colour is never the only cue.
 */
export const chartSeries = [
  '#3D2FE3',
  '#8B84F0',
  '#0B7A54',
  '#D0342C',
  '#C98A00',
  '#5B5B60',
] as const;

/**
 * The three product categories, coloured by WHAT THEY ARE rather than by rank —
 * so filtering or a change in the mix never repaints a category, and Sariya is
 * the same colour on every screen and in every period.
 *
 * Distinct in hue AND in value, so they stay apart in greyscale and for the most
 * common colour blindness. Deliberately avoids the money semantics: green and red
 * mean received and due everywhere else in the app, so neither is used here.
 */
/**
 * The two fleets, used by the Vehicle chart's bars AND its money lines.
 *
 * Own keeps the app's data colour so it ties to every other chart; hired takes
 * the ochre already used for cement. Deliberately not green/red — those mean
 * received and due everywhere else, and neither fleet is good or bad news.
 * The pair has to stay distinguishable at 6px (a bar) and at 2px (a line).
 */
export const fleetColors = {
  own: '#3D2FE3',
  hired: '#C98A00',
} as const;

export const categoryColors = {
  /** Electric violet gives structural steel a confident anchor. */
  tmt: '#7657F6',
  /** Coral makes cement visible at a glance, even in a thin stack. */
  cement: '#FF795B',
  hardware: '#00A8C6',
} as const;

/**
 * Colours for DRAWN THINGS — the launch screen's rods and cement sack.
 *
 * Kept apart from the palette because they are not interface colours: nothing
 * here is tappable, readable as a figure, or subject to a contrast rule. They
 * answer to the material instead. TMT bar is blackish grey, so the rods are
 * steel and not the app's indigo, which is what made the first launch screen
 * look like a chart rather than a stack of bar.
 *
 * Each material has three values because a cylinder needs them: a body, a lit
 * edge where the light catches, and a shadow along the far side. That is what
 * makes a flat rectangle read as round.
 */
export const materials = {
  steel: {
    body: '#3C4046',
    /** The highlight running down a rod, and the ribs. */
    light: '#8E969F',
    shadow: '#23262A',
  },
  cement: {
    /** Kraft paper. */
    body: '#D8C9A8',
    light: '#EFE4CB',
    shadow: '#B09B72',
    /** The printed band every sack carries. */
    print: '#3C4046',
    /** Dust thrown up when it lands. */
    dust: '#C9BCA0',
  },
} as const;

export type ColorName = keyof typeof palette;
