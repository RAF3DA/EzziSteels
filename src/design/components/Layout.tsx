// src/design/components/Layout.tsx
//
// Small structural pieces that would otherwise be re-declared as one-off Views
// with inline styles on every screen.

import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import type { Paise } from '../../core/models/money';
import { palette } from '../tokens/colors';
import { spacing, touch } from '../tokens/spacing';
import { AppText } from './AppText';
import { MoneyText } from './MoneyText';

export function Divider({ inset = false }: { inset?: boolean }) {
  return <View style={[styles.divider, inset && styles.dividerInset]} />;
}

/** Vertical gap between blocks. `size` uses the spacing scale. */
export function Spacer({ size = 'base' }: { size?: keyof typeof spacing }) {
  return <View style={{ height: spacing[size] }} />;
}

export type SectionHeaderProps = {
  title: string;
  /** Optional right-hand text action, e.g. "See all". */
  actionLabel?: string;
  onAction?: () => void;
};

export function SectionHeader({ title, actionLabel, onAction }: SectionHeaderProps) {
  return (
    <View style={styles.sectionHeader}>
      <AppText variant="overline" tone="muted">
        {title}
      </AppText>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} accessibilityRole="button" accessibilityLabel={actionLabel} style={styles.link}>
          <AppText variant="label" tone="primary">
            {actionLabel}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

export type KeyValueRowProps = {
  label: string;
  /** Money as paise, or any other value already turned into text. */
  value: Paise | string;
  /** Bigger type and a top rule — for the final "Grand total" line. */
  emphasis?: boolean;
  tone?: 'plain' | 'due' | 'paid' | 'muted';
  style?: StyleProp<ViewStyle>;
};

/** A line in a totals block: label on the left, amount right-aligned on the right. */
export function KeyValueRow({ label, value, emphasis = false, tone = 'plain', style }: KeyValueRowProps) {
  return (
    <View style={[styles.kv, emphasis && styles.kvEmphasis, style]}>
      <AppText variant={emphasis ? 'title' : 'body'} tone={emphasis ? 'default' : 'secondary'}>
        {label}
      </AppText>
      {typeof value === 'string' ? (
        <AppText variant={emphasis ? 'title' : 'bodyStrong'} numeric>
          {value}
        </AppText>
      ) : (
        <MoneyText value={value} size={emphasis ? 'large' : 'body'} tone={tone} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: palette.border },
  dividerInset: { marginLeft: spacing.base + 44 + spacing.md },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    minHeight: touch.compact - spacing.sm,
  },
  link: { minHeight: touch.compact - spacing.sm, justifyContent: 'center', paddingLeft: spacing.md },
  kv: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  kvEmphasis: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: palette.border,
    marginTop: spacing.xs,
    paddingTop: spacing.md,
  },
});
