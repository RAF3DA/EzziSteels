// The cap is the rule that stops "mark paid" creating a credit balance, and a
// credit is money the shop owes BACK. It is pinned here rather than left to the
// two screens that call it, because those two screens had already drifted apart
// on exactly this point.

import { fromRupees, ZERO } from '../../models/money';
import { settlementAmount } from '../settlementRule';

describe('settlementAmount', () => {
  it('records the whole bill when the customer owes at least that much', () => {
    expect(settlementAmount(fromRupees(5000), fromRupees(20000))).toBe(fromRupees(5000));
  });

  it('records exactly the bill when it is the only thing owed', () => {
    expect(settlementAmount(fromRupees(5000), fromRupees(5000))).toBe(fromRupees(5000));
  });

  it('caps at the remaining due when the bill is larger', () => {
    // The part-settled case: a ₹2,22,183 bill against ₹1,41,671 still owed.
    expect(settlementAmount(fromRupees(222183), fromRupees(141671))).toBe(fromRupees(141671));
  });

  it('records nothing when the account is already clear', () => {
    expect(settlementAmount(fromRupees(5000), ZERO)).toBe(ZERO);
  });

  it('records nothing when the account is in credit', () => {
    // A negative due must never become a negative payment, which would INCREASE
    // what the customer owes.
    expect(settlementAmount(fromRupees(5000), fromRupees(-3000))).toBe(ZERO);
  });

  it('never exceeds the due, over a range of combinations', () => {
    for (let bill = 0; bill <= 20000; bill += 1250) {
      for (let due = -5000; due <= 20000; due += 1250) {
        const amount = settlementAmount(fromRupees(bill), fromRupees(due));
        expect(amount).toBeGreaterThanOrEqual(0);
        expect(amount).toBeLessThanOrEqual(fromRupees(Math.max(bill, 0)));
        if (due > 0) expect(amount).toBeLessThanOrEqual(fromRupees(due));
      }
    }
  });

  it('a run of bills against one balance never sums past the due', () => {
    // What a bulk selection does: each bill capped against what is left. Three
    // ₹5,000 bills against ₹6,000 owed must total ₹6,000, not ₹15,000.
    let due = fromRupees(6000);
    let total = 0;
    for (const bill of [fromRupees(5000), fromRupees(5000), fromRupees(5000)]) {
      const amount = settlementAmount(bill, due);
      total += amount;
      due = (due - amount) as typeof due;
    }
    expect(total).toBe(fromRupees(6000));
  });
});
