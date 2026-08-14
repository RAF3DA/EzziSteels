// src/features/reports/reportData.ts
//
// The Dashboard's queries, lifted out of the screen so the launch screen can run
// them before the screen exists (see features/launch/prefetch.ts).
//
// They live here rather than in the screen file so that prefetch and the screen
// call the SAME function. A second copy of this Promise.all would drift the first
// time a figure was added, and the symptom would be the worst kind: a dashboard
// that shows one thing on the first paint and another a moment later.

import { ZERO, type Paise } from '../../core/models/money';
import {
  earliestBillDate,
  itemSalesByPeriod,
  salesByItemType,
  salesByPeriod,
  salesBetween,
  type ItemSalesPoint,
  type PeriodGrouping,
  type SalesByType,
  type SalesPoint,
} from '../../core/repositories/billRepo';
import { totalDue } from '../../core/repositories/customerRepo';
import { receivedBetween } from '../../core/repositories/paymentRepo';
import { fillPeriods, iso, monthsBetween, MONTHS_BEFORE_YEARLY } from './periods';

export type RangeKey = '7d' | '30d' | 'quarter' | 'year' | 'all';

export type ReportData = {
  billed: Paise;
  billCount: number;
  received: Paise;
  outstanding: Paise;
  byType: SalesByType[];
  series: SalesPoint[];
  itemSeries: ItemSalesPoint[];
  /** What one bar covers. The chart labels itself from this. */
  groupBy: PeriodGrouping;
};

/** The range the Dashboard opens on, and therefore the one worth prefetching. */
export const DEFAULT_RANGE: RangeKey = 'all';

export const EMPTY_REPORT: ReportData = {
  billed: ZERO,
  billCount: 0,
  received: ZERO,
  outstanding: ZERO,
  byType: [],
  series: [],
  itemSeries: [],
  groupBy: 'month',
};

/**
 * Same windows the old Sales screen offered, each with a bucket size that suits it.
 *
 * The grouping used to be `days > 90 ? 'month' : 'day'`, which is false at exactly
 * 90 — so 30 days and 3 months both grouped by day, and the screen then showed
 * only the last 14 points of either. The two ranges rendered an identical chart.
 * Each range now has its own bucket, and every bucket in the window is drawn.
 *
 * ⚠️ `all` is the one range whose bucket cannot be decided here, because it
 * depends on how much history the shop has. It is resolved in `loadReportData`
 * against the oldest bill on file: a couple of years of monthly bars repeat the
 * same twelve month names with nothing to say which year is which, so past two
 * years the bars become years. Everything else is fixed:
 *
 *   7 days → days · 30 days → days · Quarter → weeks · Year → months
 */
export function rangeBounds(range: RangeKey): {
  from: string;
  to: string;
  groupBy: PeriodGrouping;
} {
  const today = new Date();
  const to = iso(today);

  if (range === 'all') {
    return { from: '0000-01-01', to, groupBy: 'month' };
  }

  const from = new Date(today);
  if (range === 'year') {
    // The same date a year ago — 14 Aug 2025 to 14 Aug 2026 — rather than 365
    // days back, which is a day out of step whenever a leap day falls inside the
    // window. "The year up until now" is what the shop asked for.
    from.setFullYear(from.getFullYear() - 1);
  } else {
    const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
    from.setDate(from.getDate() - (days - 1));
  }

  const groupBy: PeriodGrouping = range === 'year' ? 'month' : range === 'quarter' ? 'week' : 'day';
  return { from: iso(from), to, groupBy };
}

/** Every figure on the Dashboard, for one range. All SQL aggregates. */
export async function loadReportData(range: RangeKey): Promise<ReportData> {
  const bounds = rangeBounds(range);
  let { from, groupBy } = bounds;
  const { to } = bounds;

  if (range === 'all') {
    // The window starts at the first bill rather than at year zero, so the chart
    // has a real left edge to fill from and the bucket can be chosen from how
    // much history there actually is.
    const earliest = await earliestBillDate();
    if (earliest !== null) {
      from = earliest;
      groupBy = monthsBetween(earliest, to) >= MONTHS_BEFORE_YEARLY ? 'year' : 'month';
    }
  }

  const [totals, collected, owed, types, points, itemPoints] = await Promise.all([
    salesBetween(from, to),
    receivedBetween(from, to),
    totalDue(),
    salesByItemType(from, to),
    salesByPeriod(from, to, groupBy),
    itemSalesByPeriod(from, to, groupBy),
  ]);

  // Every bucket in the window, whether or not it has sales — see fillPeriods.
  const billedByPeriod = new Map(points.map(point => [point.period, point.billed]));
  const series = fillPeriods(from, to, groupBy).map(period => ({
    period,
    billed: billedByPeriod.get(period) ?? ZERO,
  }));

  return {
    billed: totals.billed,
    billCount: totals.billCount,
    received: collected,
    outstanding: owed,
    byType: types,
    series,
    itemSeries: itemPoints,
    groupBy,
  };
}
