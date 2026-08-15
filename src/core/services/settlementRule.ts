// src/core/services/settlementRule.ts
//
// How much a bill is worth against what its customer still owes.
//
// ⚠️ NO REPOSITORY IMPORT IN THIS FILE, on purpose — the same reason
// `migrations/parseLegacy.ts` and `features/reports/periods.ts` have none. The
// moment it imports a repository it drags in op-sqlite's native module, and the
// rule can no longer be unit tested; it would then only ever be exercised by
// tapping a button on a device. `settlement.ts` does the database work and
// re-exports this.

import { paise, ZERO, type Paise } from '../models/money';

/**
 * The bill's total, capped at the remaining balance.
 *
 * The cap is the whole point. A payment belongs to the CUSTOMER — every balance
 * in the app is `sum(active bills) − sum(ALL payments)` — so recording a bill's
 * full total against an account that has already part-paid it pushes the account
 * into CREDIT, and per the `totalDue` rule a credit is money the shop owes BACK.
 *
 * A due of zero or less returns zero rather than a negative figure: a negative
 * payment would INCREASE what the customer owes, which is the opposite of what
 * pressing "paid" means.
 */
export function settlementAmount(billTotal: Paise, due: Paise): Paise {
  if (due <= 0) return ZERO;
  return paise(Math.min(billTotal, due));
}
