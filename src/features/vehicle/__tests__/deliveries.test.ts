// src/features/vehicle/__tests__/deliveries.test.ts

import { fromRupees, ZERO, type Paise } from '../../../core/models/money';
import type { Delivery, FleetMonth } from '../../../core/repositories/vehicleRepo';
import {
  buildFleetSeries,
  fleetShares,
  fleetTotals,
  hasFreight,
  hasLocation,
  locationLabel,
  shortMonthLabel,
  summariseDeliveries,
} from '../deliveries';

function delivery(overrides: Partial<Delivery> = {}): Delivery {
  return {
    billId: 'bill-1',
    billDate: '2026-08-11',
    customerName: 'Rafiq Ansari',
    location: 'Moira',
    freight: fromRupees(500),
    ...overrides,
  };
}

describe('hasFreight', () => {
  it('counts a run that charged freight', () => {
    expect(hasFreight(delivery({ freight: fromRupees(1) }))).toBe(true);
  });

  // The rule the user asked for: a bill with no freight amount is not a
  // delivery, even when the truck genuinely went out.
  it('skips a run with no freight', () => {
    expect(hasFreight(delivery({ freight: ZERO }))).toBe(false);
  });

  it('skips negative freight rather than treating it as an amount', () => {
    expect(hasFreight({ freight: -100 as Paise })).toBe(false);
  });
});

describe('summariseDeliveries', () => {
  it('is empty for no deliveries', () => {
    expect(summariseDeliveries([])).toEqual({ count: 0, totalFreight: ZERO });
  });

  it('counts and totals the runs that charged freight', () => {
    const summary = summariseDeliveries([
      delivery({ billId: 'a', freight: fromRupees(500) }),
      delivery({ billId: 'b', freight: fromRupees(250) }),
    ]);

    expect(summary.count).toBe(2);
    expect(summary.totalFreight).toBe(fromRupees(750));
  });

  /**
   * The summary must agree with the rows on screen. If a zero-freight run were
   * counted here it would inflate the count above the number of visible rows,
   * which is exactly the sort of mismatch that makes the screen untrustworthy.
   */
  it('excludes zero-freight runs from both the count and the total', () => {
    const summary = summariseDeliveries([
      delivery({ billId: 'a', freight: fromRupees(500) }),
      delivery({ billId: 'b', freight: ZERO }),
      delivery({ billId: 'c', freight: fromRupees(300) }),
    ]);

    expect(summary.count).toBe(2);
    expect(summary.totalFreight).toBe(fromRupees(800));
  });

  it('stays in integer paise rather than drifting through floats', () => {
    const summary = summariseDeliveries([
      delivery({ billId: 'a', freight: fromRupees(0.1) }),
      delivery({ billId: 'b', freight: fromRupees(0.2) }),
    ]);

    expect(summary.totalFreight).toBe(fromRupees(0.3));
    expect(Number.isInteger(summary.totalFreight)).toBe(true);
  });
});

describe('locationLabel', () => {
  it('shows the location that was recorded', () => {
    expect(locationLabel('Moira Bazar')).toBe('Moira Bazar');
  });

  it('trims surrounding whitespace', () => {
    expect(locationLabel('  Moira Bazar  ')).toBe('Moira Bazar');
  });

  // Every bill written before schema v4 has no location, so this is the normal
  // case for existing data rather than an edge case.
  it('names the absence instead of leaving a blank line', () => {
    expect(locationLabel(null)).toBe('No location');
    expect(locationLabel('')).toBe('No location');
    expect(locationLabel('   ')).toBe('No location');
  });
});

describe('hasLocation', () => {
  it('is true only for a location with real content', () => {
    expect(hasLocation('Moira')).toBe(true);
    expect(hasLocation(null)).toBe(false);
    expect(hasLocation('')).toBe(false);
    expect(hasLocation('  ')).toBe(false);
  });
});

describe('shortMonthLabel', () => {
  it('names the month from a YYYY-MM key', () => {
    expect(shortMonthLabel('2026-08')).toBe('Aug');
    expect(shortMonthLabel('2026-01')).toBe('Jan');
    expect(shortMonthLabel('2026-12')).toBe('Dec');
  });

  it('falls back to the raw key rather than rendering undefined', () => {
    expect(shortMonthLabel('nonsense')).toBe('nonsense');
    expect(shortMonthLabel('2026-13')).toBe('2026-13');
  });
});

describe('buildFleetSeries', () => {
  const months: FleetMonth[] = [
    { month: '2026-07', ownCount: 4, hiredCount: 1, ownFreight: fromRupees(4000), hiredFreight: fromRupees(900) },
    { month: '2026-08', ownCount: 2, hiredCount: 3, ownFreight: fromRupees(1500), hiredFreight: fromRupees(7000) },
  ];

  it('carries trips and money for both fleets, month by month', () => {
    const series = buildFleetSeries(months);

    expect(series).toHaveLength(2);
    expect(series[0]).toEqual({
      label: 'Jul',
      ownTrips: 4,
      hiredTrips: 1,
      ownMoney: fromRupees(4000),
      hiredMoney: fromRupees(900),
    });
  });

  it('keeps the months in the order given, so the chart reads left to right in time', () => {
    expect(buildFleetSeries(months).map(p => p.label)).toEqual(['Jul', 'Aug']);
  });

  it('keeps a month with no deliveries rather than dropping it from the axis', () => {
    const series = buildFleetSeries([
      { month: '2026-09', ownCount: 0, hiredCount: 0, ownFreight: ZERO, hiredFreight: ZERO },
    ]);

    expect(series).toHaveLength(1);
    expect(series[0]).toMatchObject({ ownTrips: 0, hiredTrips: 0, ownMoney: ZERO, hiredMoney: ZERO });
  });

  it('is empty for no months', () => {
    expect(buildFleetSeries([])).toEqual([]);
  });
});

describe('fleetTotals', () => {
  const months: FleetMonth[] = [
    { month: '2026-07', ownCount: 4, hiredCount: 1, ownFreight: fromRupees(4000), hiredFreight: fromRupees(900) },
    { month: '2026-08', ownCount: 2, hiredCount: 3, ownFreight: fromRupees(1500), hiredFreight: fromRupees(7000) },
  ];

  it('sums trips and money separately for each fleet', () => {
    expect(fleetTotals(months)).toEqual({
      ownTrips: 6,
      hiredTrips: 4,
      ownMoney: fromRupees(5500),
      hiredMoney: fromRupees(7900),
    });
  });

  /**
   * The case the chart exists to show: own did more TRIPS while hired earned
   * more MONEY. If these two were ever collapsed into one figure this
   * distinction would vanish.
   */
  it('lets trips and money disagree about which fleet is bigger', () => {
    const totals = fleetTotals(months);

    expect(totals.ownTrips).toBeGreaterThan(totals.hiredTrips);
    expect(totals.ownMoney).toBeLessThan(totals.hiredMoney);
  });

  it('keeps money in integer paise', () => {
    const totals = fleetTotals([
      { month: '2026-07', ownCount: 1, hiredCount: 0, ownFreight: fromRupees(0.1), hiredFreight: ZERO },
      { month: '2026-08', ownCount: 1, hiredCount: 0, ownFreight: fromRupees(0.2), hiredFreight: ZERO },
    ]);

    expect(totals.ownMoney).toBe(fromRupees(0.3));
    expect(Number.isInteger(totals.ownMoney)).toBe(true);
  });

  it('is zero for no months', () => {
    expect(fleetTotals([])).toEqual({
      ownTrips: 0,
      hiredTrips: 0,
      ownMoney: ZERO,
      hiredMoney: ZERO,
    });
  });
});

describe('fleetShares', () => {
  it('splits the TRIP total into whole percentages', () => {
    expect(
      fleetShares({ ownTrips: 6, hiredTrips: 4, ownMoney: ZERO, hiredMoney: ZERO }),
    ).toEqual({ own: 60, hired: 40 });
  });

  /**
   * Shares are of trips, not money, on purpose — they caption the trip totals.
   * A money-heavy hired month must not move the trip share.
   */
  it('ignores money when working out the share', () => {
    expect(
      fleetShares({
        ownTrips: 6,
        hiredTrips: 4,
        ownMoney: fromRupees(1),
        hiredMoney: fromRupees(100000),
      }),
    ).toEqual({ own: 60, hired: 40 });
  });

  it('handles one fleet doing everything', () => {
    expect(
      fleetShares({ ownTrips: 5, hiredTrips: 0, ownMoney: ZERO, hiredMoney: ZERO }),
    ).toEqual({ own: 100, hired: 0 });
  });

  it('returns zero rather than NaN when nothing was delivered', () => {
    expect(
      fleetShares({ ownTrips: 0, hiredTrips: 0, ownMoney: ZERO, hiredMoney: ZERO }),
    ).toEqual({ own: 0, hired: 0 });
  });
});
