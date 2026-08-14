// src/features/reports/ReportsScreen.tsx
//
// What the shop sold, and what it actually collected.
//
// Replaces sales.tsx, which loaded every bill into JS and re-derived each total
// on every render and every filter change — including re-deriving line items out
// of the JSON blob stored on each bill. Every figure here is a SQL aggregate.
//
// One thing the old screen could not show at all: BILLED versus RECEIVED. It only
// ever summed bill totals, so a month of big invoices looked identical whether or
// not anybody had paid. Those are the two numbers a shop actually runs on.

import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

import { TMT_TYPES, CEMENT_TYPES, HARDWARE_TYPES } from '../../core/config/rates';
import { formatMoney, ZERO, type Paise } from '../../core/models/money';
import type { BillMode } from '../../core/models/types';
import type {
  ItemSalesPoint,
  PeriodGrouping,
  SalesByType,
  SalesPoint,
} from '../../core/repositories/billRepo';
import { takeWarm } from '../launch/prefetch';
// The queries live outside the screen so the launch screen can run them before
// this screen exists, and so both call the same function.
import { DEFAULT_RANGE, loadReportData, type RangeKey } from './reportData';
import { periodFullLabel, periodLabel, startsNewYear } from './periods';
import {
  AppBar,
  AppText,
  BarChart,
  Button,
  Card,
  categoryColors,
  ChartLegend,
  Divider,
  EmptyState,
  ListRow,
  Screen,
  SalesTrendChart,
  Section,
  SegmentedControl,
  spacing,
  StatTile,
} from '../../design';

type WhatSoldFilter = BillMode;

const RANGES: ReadonlyArray<{ value: RangeKey; label: string }> = [
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
  { value: 'quarter', label: 'Quarter' },
  { value: 'year', label: 'Year' },
  { value: 'all', label: 'All' },
];

/** The shop's own words: TMT bars are "Sariya". */
const CATEGORY_LABEL: Record<BillMode, string> = {
  tmt: 'Sariya',
  cement: 'Cement',
  hardware: 'Hardware',
};

/** Fixed stacking order, so a category never moves between periods. */
const CATEGORY_ORDER: readonly BillMode[] = ['tmt', 'cement', 'hardware'];

const WHAT_SOLD_FILTERS: ReadonlyArray<{ value: WhatSoldFilter; label: string }> = [
  { value: 'tmt', label: 'TMT' },
  { value: 'cement', label: 'Cement' },
  { value: 'hardware', label: 'Hardware' },
];

function categoryOf(type: string): BillMode | null {
  if ((TMT_TYPES as readonly string[]).includes(type)) return 'tmt';
  if ((CEMENT_TYPES as readonly string[]).includes(type)) return 'cement';
  if ((HARDWARE_TYPES as readonly string[]).includes(type)) return 'hardware';
  return null;
}

export default function ReportsScreen() {
  const [range, setRange] = useState<RangeKey>(DEFAULT_RANGE);
  const [whatSoldFilter, setWhatSoldFilter] = useState<WhatSoldFilter>('tmt');
  const [billed, setBilled] = useState<Paise>(ZERO);
  const [received, setReceived] = useState<Paise>(ZERO);
  const [billCount, setBillCount] = useState(0);
  const [outstanding, setOutstanding] = useState<Paise>(ZERO);
  const [byType, setByType] = useState<SalesByType[]>([]);
  const [series, setSeries] = useState<SalesPoint[]>([]);
  const [itemSeries, setItemSeries] = useState<ItemSalesPoint[]>([]);
  // What one bar covers. It is data, not a constant of the range: "All" buckets
  // by month or by year depending on how much history the shop has.
  const [groupBy, setGroupBy] = useState<PeriodGrouping>('month');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      // Prefetched behind the launch screen for the range the screen opens on,
      // so a cold start lands on figures instead of a spinner. Any other range
      // is a deliberate tap, and by then a query costs milliseconds.
      const data =
        (range === DEFAULT_RANGE ? takeWarm('reports') : undefined) ??
        (await loadReportData(range));

      setBilled(data.billed);
      setBillCount(data.billCount);
      setReceived(data.received);
      setOutstanding(data.outstanding);
      setByType(data.byType);
      setSeries(data.series);
      setItemSeries(data.itemSeries);
      setGroupBy(data.groupBy);
    } catch (err) {
      console.warn('[reports] load failed:', err);
    } finally {
      setLoading(false);
    }
  }, [range]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const averageBill = useMemo<Paise>(
    () => (billCount === 0 ? ZERO : (Math.round(billed / billCount) as Paise)),
    [billed, billCount],
  );

  /*
   * A multi-year axis carries YEARS and nothing else — one label where each year
   * starts, no month names in between. That is the shop's own reference chart:
   * its "Max" view plots daily prices under an axis reading only 2018, 2020,
   * 2022. The bars stay monthly here, because two years reduced to two bars
   * shows nothing; it is only the labels that go up a level.
   *
   * Every other range labels its own unit, so a year reads in months.
   */
  const yearAxis = groupBy === 'month' && range === 'all';
  const labelMode = yearAxis ? 'anchors' : 'auto';

  /**
   * Every bucket in the window, each bar stacked by category.
   *
   * Built from the period buckets (so empty periods still appear as gaps) joined
   * to the per-type sales rolled up by category. BarChart thins the LABELS, never
   * the bars.
   */
  const chartData = useMemo(() => {
    const byPeriod = new Map<string, Map<BillMode, number>>();
    for (const row of itemSeries) {
      const category = categoryOf(row.type);
      if (category === null) continue;
      const bucket = byPeriod.get(row.period) ?? new Map<BillMode, number>();
      bucket.set(category, (bucket.get(category) ?? 0) + row.amount);
      byPeriod.set(row.period, bucket);
    }

    return series.map((point, index) => {
      const bucket = byPeriod.get(point.period);
      return {
        label: periodLabel(point.period, series[index - 1]?.period, yearAxis),
        fullLabel: periodFullLabel(point.period, groupBy),
        anchor: yearAxis && startsNewYear(point.period, series[index - 1]?.period),
        segments: CATEGORY_ORDER.map(mode => ({
          key: mode,
          amount: (bucket?.get(mode) ?? 0) as Paise,
          color: categoryColors[mode],
        })),
      };
    });
  }, [series, itemSeries, groupBy, yearAxis]);

  const trendData = useMemo(
    () =>
      series.map((point, index) => ({
        label: periodLabel(point.period, series[index - 1]?.period, yearAxis),
        fullLabel: periodFullLabel(point.period, groupBy),
        anchor: yearAxis && startsNewYear(point.period, series[index - 1]?.period),
        amount: point.billed,
      })),
    [series, groupBy, yearAxis],
  );

  /**
   * Category totals, rolled up from the ITEM rows.
   *
   * This used to group by `bills.mode`, which is one value per bill — so a bill
   * containing cement lines but saved while the screen was on TMT filed entirely
   * under Sariya. Categorising each line by its own type is the only way the
   * split can be right, and it makes this consistent with "What sold" below.
   */
  const categoryRows = useMemo(() => {
    const totals = new Map<BillMode, number>();
    for (const row of byType) {
      const category = categoryOf(row.type);
      if (category === null) continue;
      totals.set(category, (totals.get(category) ?? 0) + row.amount);
    }

    const total = [...totals.values()].reduce((sum, value) => sum + value, 0);
    return [...totals.entries()]
      .map(([mode, amount]) => ({
        mode,
        amount: amount as Paise,
        share: total === 0 ? 0 : Math.round((amount / total) * 100),
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [byType]);

  const visibleItems = useMemo(
    () => byType.filter(row => categoryOf(row.type) === whatSoldFilter),
    [byType, whatSoldFilter],
  );

  /*
   * Empty means nothing HAPPENED, not merely that nothing was billed.
   *
   * This was `billCount === 0`, so a week in which the shop wrote no new bills
   * but collected ₹36,820 against old ones reported "Nothing in this period" —
   * while the Received tile it was hiding held the very figure that made the
   * statement false. Money coming in is the other half of what this screen is
   * for.
   */
  const empty = !loading && billCount === 0 && received === ZERO;

  return (
    <Screen scroll>
      <AppBar title="Dashboard" subtitle="What sold, and what came in" />

      <SegmentedControl segments={RANGES} value={range} onChange={setRange} accessibilityLabel="Period" />

      {empty ? (
        <EmptyState
          icon="chart-bar"
          title="Nothing in this period"
          message="Save a bill, or choose a longer period."
        />
      ) : (
        <>
          {/* The pair the old screen never showed together.

              All four figures count up. On this screen that is not decoration:
              changing the period is the main thing the shop does here, and the
              tick is what says which figures moved and in which direction. */}
          <Section title="Money" appearIndex={0}>
            <View style={styles.tiles}>
              <StatTile
                label="Billed"
                value={billed}
                icon="file-document-outline"
                animate
                caption={`${billCount} bill${billCount === 1 ? '' : 's'}`}
              />
              <StatTile
                label="Received"
                value={received}
                icon="cash-check"
                tone="paid"
                animate
                caption="Payments in period"
              />
            </View>
            <View style={styles.tiles}>
              <StatTile
                label="Average bill"
                value={averageBill}
                icon="calculator-variant-outline"
                animate
              />
              {/*
                Outstanding is deliberately NOT window-scoped. It used to be
                `billed − received` within the period, which compares two different
                populations: a payment made this month usually settles a bill from
                an earlier one. Over 30 days that produced −₹19,91,980 shown in
                green, as if the shop were ahead. What a shop actually wants here
                is the real book balance, which is what Customers shows too.
              */}
              <StatTile
                label="Outstanding"
                value={outstanding}
                icon="alert-circle-outline"
                tone={outstanding > 0 ? 'due' : 'paid'}
                animate
                caption="Owed across all customers"
              />
            </View>
          </Section>

          {/* The blocks arrive in the order they are read, 45ms apart, so it lands
              as one wave rather than four separate events. `appearIndex` is the
              position in that wave. */}
          <Section appearIndex={1}>
            <AppText variant="overline" tone="muted">
              Sales trend
            </AppText>
            {/* No headline figure here. It was the same number as the Billed tile
                directly above, so the chart's own card was repeating what the
                reader had just been told — and the chart is about the SHAPE of
                sales over time, which a total says nothing about. */}
            <Card>{trendData.length > 1 ? <SalesTrendChart data={trendData} labelMode={labelMode} /> : null}</Card>
          </Section>

          {/*
            One section instead of two: the chart shows the mix over time and the
            legend carries the same figures the old "By category" list did, next to
            the colour that explains them.
          */}
          <Section title="Sales by category" sheet appearIndex={2}>
            {categoryRows.length === 0 ? (
              <AppText variant="body" tone="muted">
                No sales in this period.
              </AppText>
            ) : (
              <>
                {chartData.length > 1 ? (
                  <BarChart
                    data={chartData}
                    segmentLabels={CATEGORY_LABEL}
                    labelMode={labelMode}
                    formatExact={total => formatMoney(total as Paise)}
                  />
                ) : null}
                <ChartLegend
                  entries={categoryRows.map(row => ({
                    key: row.mode,
                    label: CATEGORY_LABEL[row.mode],
                    amount: row.amount,
                    color: categoryColors[row.mode],
                    share: row.share,
                  }))}
                />
              </>
            )}
          </Section>
          <AppText variant="caption" tone="muted">
            Line-item totals, split by what each line actually was — so a bill containing both cement
            and bar counts towards both. Labour and freight are not included, which is why this comes
            to less than billed.
          </AppText>

          <Section title="What sold" appearIndex={3}>
            <View style={styles.filterRow}>
              {WHAT_SOLD_FILTERS.map(option => (
                <Button
                  key={option.value}
                  label={option.label}
                  size="medium"
                  fullWidth={false}
                  variant={option.value === whatSoldFilter ? 'primary' : 'secondary'}
                  onPress={() => setWhatSoldFilter(option.value)}
                />
              ))}
            </View>

            {visibleItems.length === 0 ? (
              <AppText variant="body" tone="muted">
                No {CATEGORY_LABEL[whatSoldFilter]} line items in this period.
              </AppText>
            ) : (
              <Card padded={false}>
                {visibleItems.slice(0, 12).map((row, index) => {
                  const category = categoryOf(row.type);
                  const detail = [
                    row.quantity > 0 ? `${row.quantity} no.` : null,
                    row.weightGrams > 0 ? `${(row.weightGrams / 1000).toFixed(1)} kg` : null,
                    category === null ? null : CATEGORY_LABEL[category],
                  ]
                    .filter(Boolean)
                    .join(' · ');

                  return (
                    <React.Fragment key={row.type}>
                      {index > 0 ? <Divider inset /> : null}
                      <ListRow
                        title={row.type}
                        subtitle={detail}
                        amount={row.amount}
                        showChevron={false}
                        icon="package-variant-closed"
                      />
                    </React.Fragment>
                  );
                })}
              </Card>
            )}
            <AppText variant="caption" tone="muted">
              Line-item totals — labour and freight are not included here, so this will be less than the
              billed figure above.
            </AppText>
          </Section>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', gap: spacing.md },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
