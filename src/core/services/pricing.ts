// src/core/services/pricing.ts
//
// Every ₹ formula in the business, as pure functions.
//
// These rules used to live inside home.tsx's component body and JSX — the three
// mode-dependent amount formulas inside `addEntry`, the labour lines as two
// `.toFixed(2)` string expressions, and the grand total as one expression that
// parseFloat'd its own formatted output back into numbers. None of it could be
// tested or changed without reading the whole 1,100-line screen.
//
// Two things are preserved exactly, because they are what the shop has always
// charged and what its customers have always been quoted:
//
//   1. A line amount is ROUNDED UP to the whole rupee (`Math.ceil` in the old
//      code). Never rounded down, never left with paise.
//   2. Labour applies only to TMT bar lines, is charged per bhari, and is charged
//      a SECOND time when the load also has to be unloaded.
//
// Everything here works in integer paise. The old code multiplied rupee floats
// and then re-parsed formatted strings, which is how "1,234" could become 1.

import { ceilToRupee, multiplyMoney, paise, ZERO, type Paise } from '../models/money';
import { attractsLabour, DEFAULT_RATES, type Rates } from '../config/rates';
import type { BillMode } from '../models/types';

/** One line as the user has entered it so far. Nulls mean "not filled in". */
export type LineInput = {
  type: string;
  /** Count of bharis, bags or pieces. */
  bharis: number | null;
  /** Weight in grams. */
  weightGrams: number | null;
  /** Rate per unit, in paise. */
  rate: Paise | null;
};

/**
 * The amount for one line, rounded up to the rupee.
 *
 * The formula depends on the mode, exactly as `addEntry` chose it:
 *
 *   tmt       weight × rate
 *   cement    bharis × rate            (bags, not weight)
 *   hardware  weight × rate, else bharis × rate, else weight × bharis
 *
 * That last hardware fallback multiplies a weight by a count and treats the
 * result as rupees. It is not dimensionally meaningful, but it is what the shop
 * has been billing, so it is preserved rather than "corrected".
 *
 * Returns null when the line does not have the inputs its formula needs — the
 * old code silently `return`ed from addEntry in that case, so nothing was added.
 */
export function lineAmount(mode: BillMode, input: LineInput): Paise | null {
  const { bharis, weightGrams, rate } = input;

  const hasBharis = bharis !== null && bharis > 0;
  const hasWeight = weightGrams !== null && weightGrams > 0;
  const hasRate = rate !== null;

  switch (mode) {
    case 'cement':
      // The old guard was `isNaN(r) || isNaN(b) || b <= 0`.
      if (!hasRate || !hasBharis) return null;
      return ceilToRupee(multiplyMoney(rate, bharis));

    case 'hardware':
      if (hasWeight && hasRate) return ceilToRupee(perKilogram(weightGrams, rate));
      if (hasBharis && hasRate) return ceilToRupee(multiplyMoney(rate, bharis));
      if (hasWeight && hasBharis) return ceilToRupee(weightTimesCount(weightGrams, bharis));
      return null;

    case 'tmt':
    default:
      if (!hasWeight || !hasRate) return null;
      return ceilToRupee(perKilogram(weightGrams, rate));
  }
}

/**
 * weight × rate, where weight is in grams and rate is paise per kilogram.
 *
 *   paise = grams / 1000 × ratePaise
 *
 * Done as one integer division at the end so 1250.5 kg at ₹56.50 is exact rather
 * than accumulating float error.
 */
function perKilogram(grams: number, ratePerKg: Paise): Paise {
  return paise(Math.round((grams * ratePerKg) / 1000));
}

/**
 * weight × bharis, the hardware fallback, with the product read as rupees.
 *
 *   rupees = grams / 1000 × count   →   paise = grams × count / 10
 */
function weightTimesCount(grams: number, count: number): Paise {
  return paise(Math.round((grams * count) / 10));
}

/** Why a line cannot be added, or null when it is fine. Mirrors the old silent guards, but says so. */
export function validateLine(mode: BillMode, input: LineInput): string | null {
  if (input.type.trim() === '') return 'Choose an item type';

  switch (mode) {
    case 'cement':
      if (input.rate === null) return 'Enter a rate';
      if (input.bharis === null || input.bharis <= 0) return 'Enter how many bags';
      return null;

    case 'hardware':
      if (lineAmount(mode, input) === null) {
        return 'Enter a rate with either a weight or a quantity';
      }
      return null;

    case 'tmt':
    default:
      if (input.weightGrams === null || input.weightGrams <= 0) return 'Enter a weight';
      if (input.rate === null) return 'Enter a rate';
      return null;
  }
}

/** A line that has already been priced. */
export type PricedLine = {
  type: string;
  bharis: number | null;
  weightGrams: number | null;
  rate: Paise | null;
  amount: Paise;
};

/** Total bharis across the lines that attract labour — TMT bars only. */
export function totalBharis(lines: readonly PricedLine[]): number {
  return lines.reduce((sum, line) => (attractsLabour(line.type) ? sum + (line.bharis ?? 0) : sum), 0);
}

/** Total weight in grams across every line, for the invoice's summary row. */
export function totalWeightGrams(lines: readonly PricedLine[]): number {
  return lines.reduce((sum, line) => sum + (line.weightGrams ?? 0), 0);
}

export type LabourBreakdown = {
  loading: Paise;
  /** Zero unless the load is also being unloaded. */
  unloading: Paise;
  total: Paise;
  bharis: number;
};

/**
 * Labour for a set of lines.
 *
 * Charged per bhari for loading, and the same amount again for unloading when
 * the customer is paying for it. Only TMT bar lines count — cement and hardware
 * lines never attracted labour, which is why the old code filtered on the bar
 * size list before summing.
 */
export function labourFor(
  lines: readonly PricedLine[],
  options: { unloading?: boolean } = {},
  rates: Rates = DEFAULT_RATES,
): LabourBreakdown {
  const bharis = totalBharis(lines);
  if (bharis <= 0) {
    return { loading: ZERO, unloading: ZERO, total: ZERO, bharis: 0 };
  }

  const loading = multiplyMoney(rates.labourPerBhari, bharis);
  const unloading = options.unloading === true ? loading : ZERO;

  return { loading, unloading, total: paise(loading + unloading), bharis };
}

export type BillTotals = {
  itemsTotal: Paise;
  labour: LabourBreakdown;
  freight: Paise;
  oldBalance: Paise;
  grandTotal: Paise;
  totalWeightGrams: number;
};

export type BillExtras = {
  freight?: Paise;
  /** Balance carried forward from the customer's previous bills. */
  oldBalance?: Paise;
  unloading?: boolean;
};

/**
 * The whole bill.
 *
 *   items + labour(loading + unloading) + freight + old balance
 *
 * The old expression added `parseFloat(labourLoading) + parseFloat(labourUnloading)`
 * — re-parsing strings it had just formatted — and only added labour at all when
 * `bhariEntries.length > 0`. That guard is redundant here: labourFor() already
 * returns zero when there are no bharis to charge for.
 */
export function billTotals(
  lines: readonly PricedLine[],
  extras: BillExtras = {},
  rates: Rates = DEFAULT_RATES,
): BillTotals {
  const itemsTotal = lines.reduce<number>((sum, line) => sum + line.amount, 0) as Paise;
  const labour = labourFor(lines, { unloading: extras.unloading }, rates);
  const freight = extras.freight ?? ZERO;
  const oldBalance = extras.oldBalance ?? ZERO;

  return {
    itemsTotal,
    labour,
    freight,
    oldBalance,
    grandTotal: paise(itemsTotal + labour.total + freight + oldBalance),
    totalWeightGrams: totalWeightGrams(lines),
  };
}

// ── Vehicle EMI tracker ──────────────────────────────────────────────────────

export type VehicleMonth = {
  /** Freight collected this month. */
  freight: Paise;
  /** Number of delivery trips, used to pay the driver. */
  trips: number;
  /** Fuel, repairs, tolls. */
  expenses: Paise;
};

export type VehicleStats = {
  freight: Paise;
  trips: number;
  driverCost: Paise;
  expenses: Paise;
  /** What is left of the freight after the driver and running costs. */
  net: Paise;
  /** net − EMI. Negative means the month did not cover the instalment. */
  surplus: Paise;
  /** How much of the EMI the month covered, clamped to 0–100 for the progress bar. */
  percentOfEmi: number;
  emiCovered: boolean;
};

/**
 * The truck's month: freight from the real bills, less the driver and running costs.
 *
 * There used to be a second "demo" variant that measured hand-logged freight
 * straight against the EMI, with no driver pay and no expenses. It existed so the
 * shop could model the truck before buying it; the truck has arrived, so it is
 * gone. (Removed with the demo UI — see the note in features/vehicle.)
 */
export function liveVehicleStats(month: VehicleMonth, rates: Rates = DEFAULT_RATES): VehicleStats {
  const driverCost = multiplyMoney(rates.driverPerTrip, month.trips);
  const net = paise(month.freight - driverCost - month.expenses);
  return buildStats(
    { freight: month.freight, trips: month.trips, driverCost, expenses: month.expenses, net },
    rates,
  );
}

function buildStats(
  parts: { freight: Paise; trips: number; driverCost: Paise; expenses: Paise; net: Paise },
  rates: Rates,
): VehicleStats {
  const emi = rates.vehicleEmiPerMonth;
  const percent = emi === 0 ? 0 : (parts.net / emi) * 100;

  return {
    ...parts,
    surplus: paise(parts.net - emi),
    percentOfEmi: Math.min(Math.max(percent, 0), 100),
    emiCovered: parts.net >= emi,
  };
}
