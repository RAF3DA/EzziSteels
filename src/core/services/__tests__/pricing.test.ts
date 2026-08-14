import { DEFAULT_RATES } from '../../config/rates';
import { formatMoney, fromRupees, paise, ZERO, type Paise } from '../../models/money';
import {
  billTotals,
  labourFor,
  lineAmount,
  liveVehicleStats,
  totalBharis,
  totalWeightGrams,
  validateLine,
  type PricedLine,
} from '../pricing';

const kg = (n: number) => Math.round(n * 1000);
const rs = (n: number) => fromRupees(n);

function line(overrides: Partial<PricedLine> = {}): PricedLine {
  return {
    type: '8 mm',
    bharis: 10,
    weightGrams: kg(1000),
    rate: rs(56),
    amount: rs(56000),
    ...overrides,
  };
}

describe('lineAmount', () => {
  it('prices a TMT line as weight × rate', () => {
    const amount = lineAmount('tmt', { type: '8 mm', bharis: 10, weightGrams: kg(1000), rate: rs(56) });
    expect(formatMoney(amount!)).toBe('₹56,000');
  });

  it('rounds up to the whole rupee, as the shop has always billed', () => {
    // 1250.5 kg × ₹56.50 = ₹70,653.25 → ₹70,654
    const amount = lineAmount('tmt', {
      type: '8 mm',
      bharis: null,
      weightGrams: kg(1250.5),
      rate: paise(5650),
    });
    expect(formatMoney(amount!)).toBe('₹70,654');
  });

  it('never rounds a fractional amount down', () => {
    // 1 kg × ₹10.01 = ₹10.01 → ₹11
    const amount = lineAmount('tmt', { type: '6 mm', bharis: null, weightGrams: kg(1), rate: paise(1001) });
    expect(formatMoney(amount!)).toBe('₹11');
  });

  it('prices cement by the bag, ignoring weight', () => {
    const amount = lineAmount('cement', {
      type: 'Wonder',
      bharis: 25,
      weightGrams: kg(1250),
      rate: rs(350),
    });
    expect(formatMoney(amount!)).toBe('₹8,750');
  });

  it('rejects a cement line with no bags', () => {
    expect(lineAmount('cement', { type: 'Wonder', bharis: 0, weightGrams: null, rate: rs(350) })).toBeNull();
    expect(lineAmount('cement', { type: 'Wonder', bharis: null, weightGrams: null, rate: rs(350) })).toBeNull();
    expect(lineAmount('cement', { type: 'Wonder', bharis: 25, weightGrams: null, rate: null })).toBeNull();
  });

  describe('hardware, which falls back through three formulas in order', () => {
    it('prefers weight × rate', () => {
      const amount = lineAmount('hardware', {
        type: 'B/W',
        bharis: 3,
        weightGrams: kg(10),
        rate: rs(150),
      });
      expect(formatMoney(amount!)).toBe('₹1,500');
    });

    it('falls back to quantity × rate when there is no weight', () => {
      const amount = lineAmount('hardware', { type: 'Keel', bharis: 3, weightGrams: null, rate: rs(150) });
      expect(formatMoney(amount!)).toBe('₹450');
    });

    it('falls back to weight × quantity when there is no rate', () => {
      // Preserved from the old addEntry: not dimensionally meaningful, but it is
      // what the shop has been billing.
      const amount = lineAmount('hardware', { type: 'Tape', bharis: 4, weightGrams: kg(25), rate: null });
      expect(formatMoney(amount!)).toBe('₹100');
    });

    it('rejects a line with only one usable input', () => {
      expect(lineAmount('hardware', { type: 'B/W', bharis: null, weightGrams: null, rate: rs(150) })).toBeNull();
      expect(lineAmount('hardware', { type: 'B/W', bharis: 5, weightGrams: null, rate: null })).toBeNull();
    });
  });

  it('rejects a TMT line missing weight or rate', () => {
    expect(lineAmount('tmt', { type: '8 mm', bharis: 10, weightGrams: null, rate: rs(56) })).toBeNull();
    expect(lineAmount('tmt', { type: '8 mm', bharis: 10, weightGrams: kg(100), rate: null })).toBeNull();
  });
});

describe('validateLine', () => {
  it('explains what is missing instead of failing silently', () => {
    expect(validateLine('tmt', { type: '', bharis: null, weightGrams: null, rate: null })).toBe(
      'Choose an item type',
    );
    expect(validateLine('tmt', { type: '8 mm', bharis: null, weightGrams: null, rate: rs(56) })).toBe(
      'Enter a weight',
    );
    expect(validateLine('tmt', { type: '8 mm', bharis: null, weightGrams: kg(10), rate: null })).toBe(
      'Enter a rate',
    );
    expect(validateLine('cement', { type: 'Wonder', bharis: 0, weightGrams: null, rate: rs(350) })).toBe(
      'Enter how many bags',
    );
    expect(validateLine('hardware', { type: 'B/W', bharis: null, weightGrams: null, rate: rs(1) })).toBe(
      'Enter a rate with either a weight or a quantity',
    );
  });

  it('passes a complete line', () => {
    expect(validateLine('tmt', { type: '8 mm', bharis: 10, weightGrams: kg(100), rate: rs(56) })).toBeNull();
  });
});

describe('labourFor', () => {
  it('charges ₹20 per bhari for loading', () => {
    const labour = labourFor([line({ bharis: 10 })]);
    expect(formatMoney(labour.loading)).toBe('₹200');
    expect(labour.unloading).toBe(0);
    expect(formatMoney(labour.total)).toBe('₹200');
  });

  it('charges the same again when the load is also unloaded', () => {
    const labour = labourFor([line({ bharis: 10 })], { unloading: true });
    expect(formatMoney(labour.loading)).toBe('₹200');
    expect(formatMoney(labour.unloading)).toBe('₹200');
    expect(formatMoney(labour.total)).toBe('₹400');
  });

  it('only counts TMT bars — cement and hardware never attracted labour', () => {
    const labour = labourFor([
      line({ type: '8 mm', bharis: 10 }),
      line({ type: 'Wonder', bharis: 50 }),
      line({ type: 'B/W', bharis: 30 }),
    ]);
    expect(labour.bharis).toBe(10);
    expect(formatMoney(labour.total)).toBe('₹200');
  });

  it('charges nothing when there are no bharis', () => {
    const labour = labourFor([line({ type: 'Wonder', bharis: 50 })], { unloading: true });
    expect(labour.total).toBe(0);
    expect(labour.bharis).toBe(0);
  });

  it('honours an edited labour rate', () => {
    const labour = labourFor([line({ bharis: 10 })], {}, { ...DEFAULT_RATES, labourPerBhari: rs(25) });
    expect(formatMoney(labour.total)).toBe('₹250');
  });
});

describe('billTotals', () => {
  const lines = [
    line({ type: '8 mm', bharis: 10, weightGrams: kg(1000), amount: rs(38400) }),
    line({ type: '12 mm', bharis: 4, weightGrams: kg(500), amount: rs(8500) }),
  ];

  it('adds items, labour, freight and old balance', () => {
    const totals = billTotals(lines, { freight: rs(1500), oldBalance: rs(7300) });

    expect(formatMoney(totals.itemsTotal)).toBe('₹46,900');
    expect(formatMoney(totals.labour.total)).toBe('₹280'); // 14 bharis × ₹20
    expect(formatMoney(totals.grandTotal)).toBe('₹55,980');
  });

  it('keeps the parts adding up to the total', () => {
    const t = billTotals(lines, { freight: rs(1500), oldBalance: rs(7300), unloading: true });
    expect(t.itemsTotal + t.labour.total + t.freight + t.oldBalance).toBe(t.grandTotal);
  });

  it('treats missing freight and old balance as zero', () => {
    const totals = billTotals(lines);
    expect(totals.freight).toBe(0);
    expect(totals.oldBalance).toBe(0);
    expect(formatMoney(totals.grandTotal)).toBe('₹47,180');
  });

  it('handles an empty bill', () => {
    const totals = billTotals([]);
    expect(totals.grandTotal).toBe(0);
    expect(totals.labour.total).toBe(0);
    expect(totals.totalWeightGrams).toBe(0);
  });

  it('sums weight for the invoice summary row', () => {
    expect(totalWeightGrams(lines)).toBe(kg(1500));
    expect(totalBharis(lines)).toBe(14);
  });

  it('does not drift over many lines', () => {
    const many = Array.from({ length: 500 }, () =>
      line({ type: '6 mm', bharis: 1, weightGrams: kg(1), amount: paise(1) as Paise }),
    );
    const totals = billTotals(many);
    expect(totals.itemsTotal).toBe(500);
    expect(formatMoney(totals.labour.total)).toBe('₹10,000'); // 500 bharis × ₹20
  });
});

describe('vehicle EMI tracker', () => {
  it('measures freight against the EMI', () => {
    // No trips and no expenses, so net === freight: 20,000 − 17,100.
    const stats = liveVehicleStats({ freight: rs(20000), trips: 0, expenses: ZERO });
    expect(formatMoney(stats.surplus)).toBe('₹2,900');
    expect(stats.emiCovered).toBe(true);
    // The bar is capped at 100% even though the month beat the EMI — the surplus
    // is what tells you by how much.
    expect(stats.percentOfEmi).toBe(100);
  });

  it('reports partial progress below the EMI', () => {
    // 8,550 is exactly half of 17,100.
    const stats = liveVehicleStats({ freight: rs(8550), trips: 0, expenses: ZERO });
    expect(stats.percentOfEmi).toBeCloseTo(50, 5);
  });

  it('reports a shortfall as a negative surplus', () => {
    const stats = liveVehicleStats({ freight: rs(10000), trips: 0, expenses: ZERO });
    expect(formatMoney(stats.surplus)).toBe('-₹7,100');
    expect(stats.emiCovered).toBe(false);
  });

  it('deducts driver pay and running costs', () => {
    // 30,000 freight − (12 trips × ₹50) − ₹4,000 expenses = ₹25,400 net
    const stats = liveVehicleStats({ freight: rs(30000), trips: 12, expenses: rs(4000) });

    expect(formatMoney(stats.driverCost)).toBe('₹600');
    expect(formatMoney(stats.net)).toBe('₹25,400');
    expect(formatMoney(stats.surplus)).toBe('₹8,300');
    expect(stats.emiCovered).toBe(true);
  });

  it('clamps the progress percentage to 0–100 for the bar', () => {
    expect(liveVehicleStats({ freight: rs(100000), trips: 0, expenses: ZERO }).percentOfEmi).toBe(100);
    expect(liveVehicleStats({ freight: ZERO, trips: 40, expenses: rs(5000) }).percentOfEmi).toBe(0);
  });

  it('honours edited EMI and driver rates', () => {
    const rates = { ...DEFAULT_RATES, vehicleEmiPerMonth: rs(20000), driverPerTrip: rs(80) };
    const stats = liveVehicleStats({ freight: rs(30000), trips: 10, expenses: ZERO }, rates);

    expect(formatMoney(stats.driverCost)).toBe('₹800');
    expect(formatMoney(stats.surplus)).toBe('₹9,200'); // 29,200 − 20,000
  });
});
