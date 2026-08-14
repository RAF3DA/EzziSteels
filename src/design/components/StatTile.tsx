// src/design/components/StatTile.tsx

import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

import type { Paise } from '../../core/models/money';
import { palette } from '../tokens/colors';
import { radius, shadow, spacing } from '../tokens/spacing';
import { AppText } from './AppText';
import { MoneyText } from './MoneyText';

export type StatTone = 'neutral' | 'due' | 'paid' | 'warning' | 'primary';

const tones: Record<StatTone, { bg: string; border: string; icon: string }> = {
  neutral: { bg: palette.surface, border: palette.border, icon: palette.textSecondary },
  due: { bg: palette.dangerSoft, border: palette.dangerSoft, icon: palette.danger },
  paid: { bg: palette.successSoft, border: palette.successSoft, icon: palette.success },
  warning: { bg: palette.warningSoft, border: palette.warningSoft, icon: palette.warning },
  primary: { bg: palette.primarySoft, border: palette.primarySoftBorder, icon: palette.primary },
};

export type StatTileProps = {
  label: string;
  /** Pass paise for money, or a pre-formatted string for counts ("14 bills"). */
  value: Paise | string;
  caption?: string;
  icon?: string;
  tone?: StatTone;
  /** Shrink the amount to ₹1.2L form. Use when several tiles share a row. */
  compact?: boolean;
  /**
   * Count the figure up when it arrives or changes.
   *
   * For the two or three headline tiles at the top of a screen — it is what tells
   * the shop a number moved after they changed the period. Not for a tile inside
   * a list.
   */
  animate?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
};

/** A single figure with its label. Used in rows of two or three at the top of a screen. */
export function StatTile({
  label,
  value,
  caption,
  icon,
  tone = 'neutral',
  compact = false,
  animate = false,
  onPress,
  style,
}: StatTileProps) {
  const t = tones[tone];
  const moneyTone = tone === 'due' ? 'due' : tone === 'paid' ? 'paid' : 'plain';

  const content = (
    <>
      <View style={styles.header}>
        {icon ? <Icon name={icon} size={18} color={t.icon} /> : null}
        <AppText variant="label" tone="secondary" numberOfLines={1} style={styles.label}>
          {label}
        </AppText>
      </View>

      {typeof value === 'string' ? (
        <AppText variant="moneyLarge" numeric numberOfLines={1}>
          {value}
        </AppText>
      ) : (
        <MoneyText
          value={value}
          size="large"
          tone={moneyTone}
          compact={compact}
          animate={animate}
          numberOfLines={1}
        />
      )}

      {caption ? (
        <AppText variant="caption" tone="muted" numberOfLines={1}>
          {caption}
        </AppText>
      ) : null}
    </>
  );

  const tileStyle = [styles.tile, { backgroundColor: t.bg, borderColor: t.border }, style];

  if (!onPress) return <View style={tileStyle}>{content}</View>;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}`}
      android_ripple={{ color: palette.surfaceSunken }}
      style={({ pressed }) => [tileStyle, pressed && styles.pressed]}>
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    minWidth: 140,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.base,
    gap: spacing.xs,
    ...shadow.card,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  label: { flexShrink: 1 },
  pressed: { opacity: 0.9 },
});
