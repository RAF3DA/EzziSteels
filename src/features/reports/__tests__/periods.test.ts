// The chart's buckets. `periodKey` here and `periodExpr` in billRepo must agree,
// or a bucket the database filled has no slot to be drawn in and its sales
// disappear from the chart while still counting in the totals above it.

import {
  fillPeriods,
  monthsBetween,
  periodFullLabel,
  periodKey,
  periodLabel,
  startsNewYear,
} from '../periods';

const at = (stamp: string) => new Date(`${stamp}T00:00:00`);

describe('periodKey — the JS twin of billRepo periodExpr', () => {
  it('keys a year as substr(date, 1, 4)', () => {
    expect(periodKey(at('2026-08-14'), 'year')).toBe('2026');
  });

  it('keys a month as substr(date, 1, 7)', () => {
    expect(periodKey(at('2026-08-14'), 'month')).toBe('2026-08');
  });

  it('keys a day as the date itself', () => {
    expect(periodKey(at('2026-08-14'), 'day')).toBe('2026-08-14');
  });

  // SQLite: date(d, '-' || ((strftime('%w', d) + 6) % 7) || ' days')
  // %w is 0 for Sunday, so Sunday walks back 6 days and Monday walks back none.
  it('keys a week by its MONDAY, Sunday belonging to the week just gone', () => {
    expect(periodKey(at('2026-08-10'), 'week')).toBe('2026-08-10'); // Monday
    expect(periodKey(at('2026-08-14'), 'week')).toBe('2026-08-10'); // Friday
    expect(periodKey(at('2026-08-16'), 'week')).toBe('2026-08-10'); // Sunday
    expect(periodKey(at('2026-08-17'), 'week')).toBe('2026-08-17'); // next Monday
  });

  it('walks back across a month and a year boundary', () => {
    expect(periodKey(at('2026-03-01'), 'week')).toBe('2026-02-23'); // Sunday
    expect(periodKey(at('2026-01-01'), 'week')).toBe('2025-12-29'); // Thursday
  });
});

describe('fillPeriods', () => {
  it('returns every month in the window, including the empty ones', () => {
    expect(fillPeriods('2026-01-05', '2026-04-20', 'month')).toEqual([
      '2026-01',
      '2026-02',
      '2026-03',
      '2026-04',
    ]);
  });

  it('crosses a year without dropping December or January', () => {
    expect(fillPeriods('2025-11-30', '2026-02-01', 'month')).toEqual([
      '2025-11',
      '2025-12',
      '2026-01',
      '2026-02',
    ]);
  });

  it('steps months from the 31st without skipping February', () => {
    // Naively adding a month to 31 Jan lands on 3 March and February is lost.
    expect(fillPeriods('2026-01-31', '2026-04-30', 'month')).toContain('2026-02');
  });

  it('returns years for a multi-year window', () => {
    expect(fillPeriods('2024-06-01', '2026-08-14', 'year')).toEqual(['2024', '2025', '2026']);
  });

  it('returns Mondays for a week window, starting with the week the range opens in', () => {
    expect(fillPeriods('2026-08-12', '2026-09-02', 'week')).toEqual([
      '2026-08-10',
      '2026-08-17',
      '2026-08-24',
      '2026-08-31',
    ]);
  });

  it('returns every day of a daily window, inclusive of both ends', () => {
    const days = fillPeriods('2026-08-01', '2026-08-31', 'day');
    expect(days).toHaveLength(31);
    expect(days[0]).toBe('2026-08-01');
    expect(days[30]).toBe('2026-08-31');
  });

  it('gives one bucket when both ends are the same day', () => {
    expect(fillPeriods('2026-08-14', '2026-08-14', 'day')).toEqual(['2026-08-14']);
  });

  it('gives nothing when the range runs backwards, rather than looping', () => {
    expect(fillPeriods('2026-08-14', '2026-08-01', 'day')).toEqual([]);
  });

  it('is bounded, so a from-date of year zero cannot hang the screen', () => {
    expect(fillPeriods('0000-01-01', '2026-08-14', 'day').length).toBeLessThanOrEqual(4000);
  });
});

describe('periodLabel', () => {
  // The default. A year view reads in months, and every month in a rolling
  // twelve appears exactly once, so there is nothing for a year to disambiguate.
  it('labels every month with its name when markYear is off', () => {
    expect(periodLabel('2025-11', undefined)).toBe('Nov');
    expect(periodLabel('2026-01', '2025-12')).toBe('Jan');
    expect(periodLabel('2026-07', '2026-06')).toBe('Jul');
  });

  // The multi-year view: the axis carries years, and only years.
  it('labels the bucket that opens a year with the year when markYear is on', () => {
    expect(periodLabel('2025-11', undefined, true)).toBe('2025');
    expect(periodLabel('2026-01', '2025-12', true)).toBe('2026');
  });

  it('still labels mid-year months by name when markYear is on', () => {
    // They are not drawn in 'anchors' mode, but the label has to be right for
    // the tap readout and for the axis when the mode ever changes.
    expect(periodLabel('2026-07', '2026-06', true)).toBe('Jul');
  });

  it('passes a year bucket through', () => {
    expect(periodLabel('2025', '2024')).toBe('2025');
  });

  it('labels a day as d/m without leading zeros', () => {
    expect(periodLabel('2026-08-04', '2026-08-03')).toBe('4/8');
  });
});

describe('startsNewYear — which buckets anchor the axis', () => {
  it('is true for the first bucket of a series and for each January after it', () => {
    expect(startsNewYear('2025-02', undefined)).toBe(true);
    expect(startsNewYear('2026-01', '2025-12')).toBe(true);
  });

  it('is false inside a year', () => {
    expect(startsNewYear('2026-07', '2026-06')).toBe(false);
  });

  it('is false for a bucket that is already a year', () => {
    expect(startsNewYear('2026', '2025')).toBe(false);
  });
});

describe('periodFullLabel', () => {
  it('names a month in full', () => {
    expect(periodFullLabel('2026-07', 'month')).toBe('July 2026');
  });

  it('names a week by the day it starts', () => {
    expect(periodFullLabel('2026-08-10', 'week')).toBe('Week of 10 Aug 2026');
  });

  it('names a day plainly', () => {
    expect(periodFullLabel('2026-08-10', 'day')).toBe('10 Aug 2026');
  });

  it('names a year as itself', () => {
    expect(periodFullLabel('2026', 'year')).toBe('2026');
  });
});

describe('monthsBetween', () => {
  it('counts whole months across a year boundary', () => {
    expect(monthsBetween('2025-02-18', '2026-08-14')).toBe(18);
    expect(monthsBetween('2024-08-01', '2026-08-14')).toBe(24);
  });
});
