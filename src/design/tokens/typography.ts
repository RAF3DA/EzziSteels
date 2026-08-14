// src/design/tokens/typography.ts
//
// Body text starts at 16 — the users are not looking at this from 30cm away in
// good light. Money uses tabular figures so digits line up column-to-column in
// lists and totals, which is what makes a bill scannable.

import { Platform, type TextStyle } from 'react-native';

/** Locks every digit to the same advance width. Supported on both platforms in RN 0.80. */
export const tabularNumbers: TextStyle = {
  fontVariant: ['tabular-nums'],
};

export const fontWeight = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
} as const satisfies Record<string, TextStyle['fontWeight']>;

/**
 * Android's system font (Roboto) is requested by weight; iOS uses San Francisco.
 * No custom font is bundled — one less thing to break the invoice's Hindi text.
 */
const family = Platform.select({ android: 'sans-serif', default: undefined });

export const textVariants = {
  /** The one number that matters on a screen: grand total, amount due. */
  display: { fontFamily: family, fontSize: 40, lineHeight: 46, fontWeight: fontWeight.bold },
  /** Section totals, stat tiles. */
  moneyLarge: { fontFamily: family, fontSize: 28, lineHeight: 34, fontWeight: fontWeight.bold },
  /** Money inside a list row. */
  money: { fontFamily: family, fontSize: 20, lineHeight: 26, fontWeight: fontWeight.semibold },

  h1: { fontFamily: family, fontSize: 24, lineHeight: 30, fontWeight: fontWeight.bold },
  h2: { fontFamily: family, fontSize: 20, lineHeight: 26, fontWeight: fontWeight.semibold },
  title: { fontFamily: family, fontSize: 17, lineHeight: 24, fontWeight: fontWeight.semibold },

  body: { fontFamily: family, fontSize: 16, lineHeight: 24, fontWeight: fontWeight.regular },
  bodyStrong: { fontFamily: family, fontSize: 16, lineHeight: 24, fontWeight: fontWeight.semibold },

  /** Field labels, button text on compact controls. */
  label: { fontFamily: family, fontSize: 14, lineHeight: 20, fontWeight: fontWeight.medium },
  /** Timestamps, helper text, units. Never for anything the user must act on. */
  caption: { fontFamily: family, fontSize: 13, lineHeight: 18, fontWeight: fontWeight.regular },
  /** ALL-CAPS section eyebrow. */
  overline: {
    fontFamily: family,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: fontWeight.semibold,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
} as const satisfies Record<string, TextStyle>;

export type TextVariant = keyof typeof textVariants;
