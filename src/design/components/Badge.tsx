// src/design/components/Badge.tsx

import React from 'react';
import { StyleSheet, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

import { palette } from '../tokens/colors';
import { radius, spacing } from '../tokens/spacing';
import { AppText, type TextTone } from './AppText';

export type BadgeTone = 'neutral' | 'primary' | 'paid' | 'due' | 'pending';

const tones: Record<BadgeTone, { bg: string; text: TextTone; icon: string }> = {
  neutral: { bg: palette.surfaceSunken, text: 'secondary', icon: palette.textSecondary },
  primary: { bg: palette.primarySoft, text: 'primary', icon: palette.primary },
  paid: { bg: palette.successSoft, text: 'success', icon: palette.success },
  due: { bg: palette.dangerSoft, text: 'danger', icon: palette.danger },
  pending: { bg: palette.warningSoft, text: 'warning', icon: palette.warning },
};

export type BadgeProps = {
  label: string;
  tone?: BadgeTone;
  icon?: string;
};

/** Status pill: Paid · Due · Partial · Archived. Always carries a word, never just a colour. */
export function Badge({ label, tone = 'neutral', icon }: BadgeProps) {
  const t = tones[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }]}>
      {icon ? <Icon name={icon} size={13} color={t.icon} /> : null}
      <AppText variant="caption" tone={t.text}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs / 2,
    borderRadius: radius.pill,
  },
});
