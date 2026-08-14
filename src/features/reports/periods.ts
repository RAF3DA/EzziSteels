// src/features/reports/periods.ts
//
// Bucketing dates for the charts: which bucket a date falls in, every bucket
// between two dates, and what to call one.
//
// ⚠️ `periodKey` is the JS TWIN of `periodExpr` in core/repositories/billRepo.
// SQL decides which bucket a bill lands in; this decides which buckets exist.
// If they disagree by so much as a day, a bucket the database filled has no slot
// to be drawn in and its sales vanish from the chart while still counting in the
// totals above it. Change them together — the tests here pin the pairing.
//
// It lives in its own file, with no database import, so it can be unit tested at
// all — the same reason migrations/parseLegacy.ts was split out.

import type { PeriodGrouping } from '../../core/repositories/billRepo';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** Bars become years once "All" covers more than this many months. */
export const MONTHS_BEFORE_YEARLY = 24;

export function iso(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate(),
  ).padStart(2, '0')}`;
}

export function monthsBetween(fromDate: string, toDate: string): number {
  const [fy, fm] = fromDate.split('-').map(Number);
  const [ty, tm] = toDate.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm);
}

/** The bucket a date belongs to. Must match `periodExpr` in billRepo exactly. */
export function periodKey(date: Date, groupBy: PeriodGrouping): string {
  const stamp = iso(date);
  if (groupBy === 'year') return stamp.slice(0, 4);
  if (groupBy === 'month') return stamp.slice(0, 7);
  if (groupBy === 'week') {
    const monday = new Date(date);
    // Sunday(0) walks back 6, Monday(1) walks back 0 — the JS twin of SQLite's
    // `(%w + 6) % 7`. Weeks are keyed by their MONDAY so a bucket can be labelled
    // as a date the shop recognises rather than as a week number.
    monday.setDate(monday.getDate() - ((date.getDay() + 6) % 7));
    return iso(monday);
  }
  return stamp;
}

/**
 * Every bucket between two dates, in order — including the ones with no sales.
 *
 * SQL can only group rows that exist, so a month the shop billed nothing in
 * simply does not come back. Drawn straight, that closes the gap and puts
 * February next to April as though March had never happened, which is a lie
 * about the shape of the year. The chart draws an empty slot instead.
 */
export function fillPeriods(fromDate: string, toDate: string, groupBy: PeriodGrouping): string[] {
  const keys: string[] = [];
  const seen = new Set<string>();
  const cursor = new Date(`${fromDate}T00:00:00`);
  const end = new Date(`${toDate}T00:00:00`);
  if (Number.isNaN(cursor.getTime()) || Number.isNaN(end.getTime())) return keys;

  /*
   * ⚠️ Month and year steps walk from the FIRST of the month, never from the
   * day the range happens to start on. `setMonth(+1)` on 31 January is 31
   * February, which JS resolves to 3 March — so February never gets a bucket and
   * a whole month of sales has nowhere to be drawn. Snapping the cursor first
   * makes the step exact for every start date.
   */
  if (groupBy === 'month' || groupBy === 'year') cursor.setDate(1);

  // A guard rather than trust: a `from` of '0000-01-01' reaching here by mistake
  // would otherwise walk two thousand years one day at a time.
  let guard = 0;
  while (cursor <= end && guard++ < 4000) {
    const key = periodKey(cursor, groupBy);
    if (!seen.has(key)) {
      seen.add(key);
      keys.push(key);
    }

    if (groupBy === 'year') cursor.setFullYear(cursor.getFullYear() + 1);
    else if (groupBy === 'month') cursor.setMonth(cursor.getMonth() + 1);
    else cursor.setDate(cursor.getDate() + (groupBy === 'week' ? 7 : 1));
  }

  return keys;
}

/**
 * The terse label under a bar: 'Jul' · '28/7' · '2025' when `markYear`.
 *
 * `markYear` is for the multi-year view, where the axis carries NOTHING BUT
 * years — one label per year, at the bucket where it starts, exactly like the
 * reference chart the shop sent. The bars stay monthly, because a couple of
 * years reduced to two bars shows nothing; it is only the labels that go up a
 * level. Every other range labels its own unit: months for a year, day/month for
 * shorter windows.
 */
export function periodLabel(
  period: string,
  previous: string | undefined,
  markYear = false,
): string {
  const parts = period.split('-');
  if (parts.length === 1) return period;
  if (parts.length === 3) return `${Number(parts[2])}/${Number(parts[1])}`;

  if (markYear && startsNewYear(period, previous)) return parts[0];
  return MONTHS[Number(parts[1]) - 1] ?? period;
}

/**
 * Is this the bucket where a new year begins?
 *
 * The charts thin their labels to stop them colliding, and the year marker is
 * the one label that CANNOT be thinned away — without it a run of months is
 * twelve names with nothing to say which year they belong to. Buckets that
 * answer true are always labelled, whatever the interval says.
 */
export function startsNewYear(period: string, previous: string | undefined): boolean {
  if (period.split('-').length === 1) return false; // already a year
  return previous === undefined || previous.slice(0, 4) !== period.slice(0, 4);
}

/** The unabbreviated name, for the tap readout: 'July 2026', 'Week of 28 Jul 2026'. */
export function periodFullLabel(period: string, groupBy: PeriodGrouping): string {
  const parts = period.split('-');
  if (parts.length === 1) return period;
  if (parts.length === 2) return `${MONTHS_FULL[Number(parts[1]) - 1] ?? period} ${parts[0]}`;

  const day = `${Number(parts[2])} ${MONTHS[Number(parts[1]) - 1] ?? ''} ${parts[0]}`;
  return groupBy === 'week' ? `Week of ${day}` : day;
}
