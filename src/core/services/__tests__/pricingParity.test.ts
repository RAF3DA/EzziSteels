// Parity with the legacy implementation.
//
// pricing.ts replaced rupee floats with integer paise. That is only a safe change
// if it produces the SAME rupee figures the shop has been printing. These tests
// re-implement the original expressions from home.tsx verbatim — floats,
// Math.ceil, .toFixed(2) and parseFloat included — and assert the new functions
// agree across a wide sweep of realistic inputs.
//
// If a deliberate pricing change is ever made, these tests are expected to fail;
// that is the point. Update them only alongside the decision to change what the
// shop charges.

import { fromRupees, paise, toRupees } from '../../models/money';
import { billTotals, labourFor, lineAmount, type PricedLine } from '../pricing';

// ── The original code, copied from home.tsx ──────────────────────────────────

/** home.tsx `addEntry`, lines 169-181. */
function legacyLineAmount(
  mode: 'tmt' | 'cement' | 'hardware',
  weight: number,
  rate: number,
  bharis: number,
): number | null {
  const w = weight;
  const r = rate;
  const b = bharis;

  if (mode === 'cement' && (isNaN(r) || isNaN(b) || b <= 0)) return null;
  if (
    mode === 'hardware' &&
    !((!isNaN(w) && !isNaN(r)) || (!isNaN(b) && !isNaN(r)) || (!isNaN(w) && !isNaN(b)))
  ) {
    return null;
  }
  if (mode === 'tmt' && (isNaN(w) || isNaN(r))) return null;

  let rawAmount = 0;
  if (mode === 'cement') {
    rawAmount = b * r;
  } else if (mode === 'hardware') {
    if (!isNaN(w) && !isNaN(r)) rawAmount = w * r;
    else if (!isNaN(b) && !isNaN(r)) rawAmount = b * r;
    else if (!isNaN(w) && !isNaN(b)) rawAmount = w * b;
  } else {
    rawAmount = !isNaN(w) ? w * r : 0;
  }

  return Math.ceil(rawAmount);
}

/** home.tsx lines 139-146. */
function legacyGrandTotal(
  entryAmounts: number[],
  totalBharis: number,
  hasBhariEntries: boolean,
  unloadingChecked: boolean,
  freight: string,
  oldBalance: string,
): number {
  const totalAmount = entryAmounts.reduce((sum, a) => sum + a, 0);
  const labourLoading = totalBharis > 0 ? (20 * totalBharis).toFixed(2) : '0';
  const labourUnloading = totalBharis > 0 && unloadingChecked ? (20 * totalBharis).toFixed(2) : '0';

  return (
    totalAmount +
    (hasBhariEntries ? parseFloat(labourLoading) + parseFloat(labourUnloading) : 0) +
    parseFloat(freight || '0') +
    parseFloat(oldBalance || '0')
  );
}

// ── Sweeps ───────────────────────────────────────────────────────────────────

const WEIGHTS_KG = [0.5, 1, 12.75, 100, 250.25, 1000, 1250.5, 4999.99];
const RATES_RS = [0.5, 1.01, 15, 54, 56.5, 350, 1500, 4200.75];
const COUNTS = [1, 2, 5, 10, 25, 100];

describe('line amounts match the original formulas', () => {
  it('agrees on every TMT weight × rate combination', () => {
    for (const w of WEIGHTS_KG) {
      for (const r of RATES_RS) {
        const expected = legacyLineAmount('tmt', w, r, NaN);
        const actual = lineAmount('tmt', {
          type: '8 mm',
          bharis: null,
          weightGrams: Math.round(w * 1000),
          rate: fromRupees(r),
        });

        expect(actual).not.toBeNull();
        expect(toRupees(actual!)).toBe(expected);
      }
    }
  });

  it('agrees on every cement bags × rate combination', () => {
    for (const b of COUNTS) {
      for (const r of RATES_RS) {
        const expected = legacyLineAmount('cement', NaN, r, b);
        const actual = lineAmount('cement', {
          type: 'Wonder',
          bharis: b,
          weightGrams: null,
          rate: fromRupees(r),
        });

        expect(toRupees(actual!)).toBe(expected);
      }
    }
  });

  it('agrees on the hardware weight × rate branch', () => {
    for (const w of WEIGHTS_KG) {
      for (const r of RATES_RS) {
        const expected = legacyLineAmount('hardware', w, r, NaN);
        const actual = lineAmount('hardware', {
          type: 'B/W',
          bharis: null,
          weightGrams: Math.round(w * 1000),
          rate: fromRupees(r),
        });

        expect(toRupees(actual!)).toBe(expected);
      }
    }
  });

  it('agrees on the hardware quantity × rate branch', () => {
    for (const b of COUNTS) {
      for (const r of RATES_RS) {
        const expected = legacyLineAmount('hardware', NaN, r, b);
        const actual = lineAmount('hardware', {
          type: 'Keel',
          bharis: b,
          weightGrams: null,
          rate: fromRupees(r),
        });

        expect(toRupees(actual!)).toBe(expected);
      }
    }
  });

  it('agrees on the hardware weight × quantity fallback', () => {
    for (const w of WEIGHTS_KG) {
      for (const b of COUNTS) {
        const expected = legacyLineAmount('hardware', w, NaN, b);
        const actual = lineAmount('hardware', {
          type: 'Tape',
          bharis: b,
          weightGrams: Math.round(w * 1000),
          rate: null,
        });

        expect(toRupees(actual!)).toBe(expected);
      }
    }
  });
});

describe('bill totals match the original expression', () => {
  const bhariCounts = [0, 1, 7, 14, 60];
  const freights = ['0', '', '1500', '2750.5'];
  const balances = ['0', '', '7300', '12499.99'];

  it('agrees across bharis, unloading, freight and old balance', () => {
    for (const bharis of bhariCounts) {
      for (const unloading of [false, true]) {
        for (const freight of freights) {
          for (const oldBalance of balances) {
            const lines: PricedLine[] = [
              {
                type: '8 mm',
                bharis,
                weightGrams: 1_000_000,
                rate: fromRupees(56),
                amount: fromRupees(38400),
              },
              {
                type: '12 mm',
                bharis: 0,
                weightGrams: 500_000,
                rate: fromRupees(55),
                amount: fromRupees(8500),
              },
            ];

            const expected = legacyGrandTotal(
              [38400, 8500],
              bharis,
              true, // both lines are TMT, so bhariEntries.length > 0
              unloading,
              freight,
              oldBalance,
            );

            const actual = billTotals(lines, {
              unloading,
              freight: freight === '' ? undefined : fromRupees(parseFloat(freight)),
              oldBalance: oldBalance === '' ? undefined : fromRupees(parseFloat(oldBalance)),
            });

            expect(toRupees(actual.grandTotal)).toBeCloseTo(expected, 2);
          }
        }
      }
    }
  });

  it('agrees on labour for every bhari count', () => {
    for (const bharis of [0, 1, 3, 14, 100, 999]) {
      const legacyLoading = bharis > 0 ? parseFloat((20 * bharis).toFixed(2)) : 0;
      const actual = labourFor([
        { type: '8 mm', bharis, weightGrams: null, rate: null, amount: paise(0) },
      ]);

      expect(toRupees(actual.loading)).toBe(legacyLoading);
      expect(toRupees(actual.total)).toBe(legacyLoading);
    }
  });
});
