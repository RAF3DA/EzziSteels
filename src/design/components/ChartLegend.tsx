// src/design/components/ChartLegend.tsx
//
// The legend for a stacked chart, carrying the numbers too.
//
// Reports used to show a chart AND a separate "By category" list of the same
// three figures. A legend that includes the amount and the share collapses the
// two into one thing to read, and puts the swatch next to the number it explains
// rather than a screen away from it.
//
// Text stays in the normal text colours — the small colour chip carries the
// identity, so a series colour is never used as a text colour.

import React from 'react';
import { StyleSheet, View } from 'react-native';

import { formatMoney, type Paise } from '../../core/models/money';
import { palette } from '../tokens/colors';
import { radius, spacing } from '../tokens/spacing';
import { AppText } from './AppText';

export type LegendEntry = {
  key: string;
  label: string;
  /**
   * `amount`, not `value` — see the note on BarSegment in BarChart.tsx.
   * A plain number so the same legend can carry counts as well as money.
   */
  amount: number;
  color: string;
  /** Whole-number percentage of the total. */
  share: number;
};

export type ChartLegendProps = {
  entries: readonly LegendEntry[];
  /** How to render each figure. Defaults to money. */
  formatValue?: (amount: number) => string;
};

export function ChartLegend({
  entries,
  formatValue = amount => formatMoney(amount as Paise),
}: ChartLegendProps) {
  return (
    <View style={styles.list}>
      {entries.map(entry => (
        <View key={entry.key} style={styles.row}>
          <View style={[styles.chip, { backgroundColor: entry.color }]} />
          <AppText variant="body" style={styles.label} numberOfLines={1}>
            {entry.label}
          </AppText>
          {/*
            A category with real sales must never read "0%". Rounding 0.5% down to
            zero next to a ₹8,584 figure looks like a bug in the app rather than a
            small share.
          */}
          <AppText variant="caption" tone="muted" numeric>
            {entry.share === 0 && entry.amount > 0 ? '<1%' : `${entry.share}%`}
          </AppText>
          <AppText variant="bodyStrong" numeric>
            {formatValue(entry.amount)}
          </AppText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  chip: { width: 12, height: 12, borderRadius: radius.sm / 2, backgroundColor: palette.border },
  label: { flex: 1 },
});
