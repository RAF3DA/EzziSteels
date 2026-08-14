// src/design/components/Card.tsx

import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { palette } from '../tokens/colors';
import { radius, shadow, spacing } from '../tokens/spacing';

export type CardTone = 'default' | 'primary' | 'success' | 'danger' | 'warning' | 'sunken';

const toneStyle: Record<CardTone, ViewStyle> = {
  default: { backgroundColor: palette.surface, borderColor: palette.border },
  primary: { backgroundColor: palette.primarySoft, borderColor: palette.primarySoftBorder },
  success: { backgroundColor: palette.successSoft, borderColor: palette.successSoft },
  danger: { backgroundColor: palette.dangerSoft, borderColor: palette.dangerSoft },
  warning: { backgroundColor: palette.warningSoft, borderColor: palette.warningSoft },
  sunken: { backgroundColor: palette.surfaceSunken, borderColor: palette.surfaceSunken },
};

export type CardProps = {
  children: React.ReactNode;
  tone?: CardTone;
  /** Internal padding. Turn off for cards that contain edge-to-edge list rows. */
  padded?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

/** The app's only container surface. Cards do not nest inside cards. */
export function Card({ children, tone = 'default', padded = true, onPress, accessibilityLabel, style }: CardProps) {
  const base = [styles.card, toneStyle[tone], padded && styles.padded, style];

  if (!onPress) {
    return <View style={base}>{children}</View>;
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      // No android_ripple — it owns the native background and stops a tone change
      // from repainting. See the note in Button.tsx.
      style={({ pressed }) => [base, pressed && styles.pressed]}>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    // No visible outline: white on the near-white canvas plus a large radius is
    // what separates a card in this system, not a border.
    borderWidth: 0,
    overflow: 'hidden',
    ...shadow.card,
  },
  padded: { padding: spacing.base },
  pressed: { opacity: 0.9 },
});
