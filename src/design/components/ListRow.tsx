// src/design/components/ListRow.tsx

import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

import type { Paise } from '../../core/models/money';
import { palette } from '../tokens/colors';
import { spacing, touch } from '../tokens/spacing';
import { fontWeight } from '../tokens/typography';
import { AppText } from './AppText';
import { Avatar } from './Avatar';
import { Badge, type BadgeTone } from './Badge';
import { MoneyText } from './MoneyText';

export type ListRowProps = {
  title: string;
  /**
   * Bold rather than semibold. For a dense list where the NAME is what the eye
   * scans — the same weight Gmail gives a sender — so it separates from the
   * subtitle beneath it without needing a gap between rows.
   */
  titleBold?: boolean;
  subtitle?: string;
  /** Second line detail, e.g. "3 items · 1,250 kg". */
  meta?: string;
  /** Initials avatar. Give either this or `icon`. */
  avatarName?: string;
  icon?: string;
  /** Right-hand amount. */
  amount?: Paise;
  amountTone?: 'plain' | 'due' | 'paid' | 'muted';
  /** Caption under the amount, e.g. the date. */
  amountCaption?: string;
  badge?: { label: string; tone?: BadgeTone };
  onPress?: () => void;
  onLongPress?: () => void;
  showChevron?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * One row of a customer / bill / payment list. Fixed 56dp minimum, amount on the
 * right in tabular figures so a column of them lines up and can be read at a glance.
 */
export function ListRow({
  title,
  titleBold = false,
  subtitle,
  meta,
  avatarName,
  icon,
  amount,
  amountTone = 'plain',
  amountCaption,
  badge,
  onPress,
  onLongPress,
  showChevron = true,
  style,
}: ListRowProps) {
  const body = (
    <>
      {avatarName || icon ? (
        <Avatar name={avatarName} icon={icon} tone={icon ? 'neutral' : 'primary'} />
      ) : null}

      <View style={styles.text}>
        <AppText variant="bodyStrong" numberOfLines={1} style={titleBold && styles.titleBold}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" tone="secondary" numberOfLines={1}>
            {subtitle}
          </AppText>
        ) : null}
        {meta ? (
          <AppText variant="caption" tone="muted" numberOfLines={1}>
            {meta}
          </AppText>
        ) : null}
        {badge ? (
          <View style={styles.badgeWrap}>
            <Badge label={badge.label} tone={badge.tone} />
          </View>
        ) : null}
      </View>

      {amount !== undefined ? (
        <View style={styles.right}>
          <MoneyText value={amount} size="row" tone={amountTone} numberOfLines={1} />
          {amountCaption ? (
            <AppText variant="caption" tone="muted" numberOfLines={1}>
              {amountCaption}
            </AppText>
          ) : null}
        </View>
      ) : null}

      {onPress && showChevron ? (
        <Icon name="chevron-right" size={24} color={palette.textMuted} />
      ) : null}
    </>
  );

  if (!onPress && !onLongPress) {
    return <View style={[styles.row, style]}>{body}</View>;
  }

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      // No android_ripple — see the note in Button.tsx. The pressed background
      // below is what gives the feedback, and it actually repaints.
      style={({ pressed }) => [styles.row, pressed && styles.pressed, style]}>
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: touch.min + spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.base,
    backgroundColor: palette.surface,
  },
  text: { flex: 1, gap: 2 },
  titleBold: { fontWeight: fontWeight.bold },
  right: { alignItems: 'flex-end', gap: 2 },
  badgeWrap: { marginTop: spacing.xs / 2 },
  pressed: { backgroundColor: palette.surfaceSunken },
});
