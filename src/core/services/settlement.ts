// src/core/services/settlement.ts
//
// Recording bills as paid — the ONE place that rule lives.
//
// It was in two places and they had already drifted. The Bills screen capped a
// payment at what the customer still owed and tagged it to the bill; the Ledger
// recorded the bill's full total, uncapped and untagged. So settling a
// part-recovered bill from the Ledger pushed the account into CREDIT, and per
// the `totalDue` rule a credit is money the shop owes BACK — it must never be
// created by pressing "paid" on a bill that was already half settled.
//
// Bulk selection is what forced the issue: paying six bills at once has to obey
// exactly the rule that paying one does, and there cannot be two answers to
// "how much is this worth?".
//
// ⚠️ MONEY STILL BELONGS TO THE CUSTOMER, NOT THE BILL. Every balance in the app
// is `sum(active bills) − sum(ALL payments)`. `billId` records which bill the
// shop was pointing at, for display only. Nothing here changes that.

import { paise, type Paise } from '../models/money';
import { getCustomerBalance } from '../repositories/customerRepo';
import { recordPayment } from '../repositories/paymentRepo';
import { settlementAmount } from './settlementRule';

export { settlementAmount } from './settlementRule';

/** The minimum a bill needs to look like for this to settle it. */
export type SettleableBill = {
  id: string;
  customerId: string;
  customerName: string;
  grandTotal: Paise;
  billDate: string;
};

export type SettledBill = {
  bill: SettleableBill;
  paymentId: string;
  /** What was actually recorded — the bill's total, or the remaining due. */
  amount: Paise;
  /** True when the customer owed less than the bill, so the figure was reduced. */
  capped: boolean;
};

export type SettleResult = {
  settled: SettledBill[];
  /** Bills whose customer already owed nothing. Nothing was written for these. */
  alreadySettled: SettleableBill[];
  /** Total actually recorded. */
  total: Paise;
  /** Payment ids, in the order written — what an undo has to delete. */
  paymentIds: string[];
};

/**
 * Record one or more bills as paid, in order, capped at what is still owed.
 *
 * ⚠️ STRICTLY SEQUENTIAL, and that is correctness rather than tidiness. The cap
 * is READ from the database, so two payments computed in parallel for the same
 * customer both read the balance from before either was written: two ₹5,000
 * bills against a ₹6,000 balance would record ₹10,000 and push the account
 * ₹4,000 into credit. Awaiting each one in turn is what makes the second read
 * see the first result. This is the same guarantee the Bills screen's `payQueue`
 * gives a burst of swipes, applied to a bulk selection.
 *
 * Never throws for a bill that turns out to owe nothing — it is reported in
 * `alreadySettled` instead, because in a selection of six that is an ordinary
 * outcome and not an error worth a dialog.
 */
export async function settleBills(bills: readonly SettleableBill[]): Promise<SettleResult> {
  const settled: SettledBill[] = [];
  const alreadySettled: SettleableBill[] = [];
  let total = 0;

  for (const bill of bills) {
    const balance = await getCustomerBalance(bill.customerId);
    const due = paise(balance === null ? 0 : Math.max(balance.due, 0));
    const amount = settlementAmount(bill.grandTotal, due);

    if (amount <= 0) {
      alreadySettled.push(bill);
      continue;
    }

    const payment = await recordPayment({
      customerId: bill.customerId,
      amount,
      direction: 'received',
      note: `Bill dated ${bill.billDate}`,
      billId: bill.id,
    });

    settled.push({ bill, paymentId: payment.id, amount, capped: amount < bill.grandTotal });
    total += amount;
  }

  return {
    settled,
    alreadySettled,
    total: paise(total),
    paymentIds: settled.map(entry => entry.paymentId),
  };
}
