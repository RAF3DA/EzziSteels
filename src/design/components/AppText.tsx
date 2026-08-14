// src/design/components/AppText.tsx

import React from 'react';
import { Text as RNText, StyleSheet, type TextProps, type TextStyle } from 'react-native';

import { palette } from '../tokens/colors';
import { textVariants, tabularNumbers, type TextVariant } from '../tokens/typography';

export type TextTone =
  | 'default'
  | 'secondary'
  | 'muted'
  | 'primary'
  | 'accent'
  | 'success'
  | 'danger'
  | 'warning'
  | 'inverse';

const toneColor: Record<TextTone, string> = {
  default: palette.text,
  secondary: palette.textSecondary,
  muted: palette.textMuted,
  /** The action colour (near-black ink). */
  primary: palette.primary,
  /** The data colour (indigo) — emphasis figures, links, progress labels. */
  accent: palette.accent,
  success: palette.success,
  danger: palette.danger,
  warning: palette.warning,
  inverse: palette.textInverse,
};

export type AppTextProps = TextProps & {
  variant?: TextVariant;
  tone?: TextTone;
  /** Lock digits to equal width. Automatic for the money variants. */
  numeric?: boolean;
  center?: boolean;
};

/**
 * Every string in the app goes through here. Two reasons: it keeps colour and
 * size on the scale, and it guarantees text is inside a <Text> — the warning the
 * old home.tsx silenced with LogBox instead of fixing.
 */
export function AppText({
  variant = 'body',
  tone = 'default',
  numeric,
  center,
  style,
  ...rest
}: AppTextProps) {
  const isMoney = variant === 'display' || variant === 'money' || variant === 'moneyLarge';
  const composed: TextStyle[] = [
    textVariants[variant] as TextStyle,
    { color: toneColor[tone] },
  ];
  if (numeric ?? isMoney) composed.push(tabularNumbers);
  if (center) composed.push(styles.center);

  return <RNText {...rest} style={[composed, style]} />;
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
});
