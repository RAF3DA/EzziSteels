import { formatMoney } from '../../../models/money';
import {
  formatIsoDate,
  parseLedger,
  parseSavedBills,
  toIsoDate,
  UNKNOWN_CUSTOMER,
} from '../parseLegacy';

/** A bill exactly as home.tsx:377 writes it. */
function legacyBill(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Raju Kumar',
    date: '2026-07-24',
    amount: '48400.00',
    freight: '1500',
    ownVehicle: true,
    pdfUri: '/storage/emulated/0/bill.pdf',
    timestamp: 1753300000000,
    entries: [
      { type: '8 mm', bharis: '10', weight: '1250.5', rate: '56.50', amount: 38400 },
    ],
    mode: 'tmt',
    status: 'active',
    ...overrides,
  };
}

describe('parseSavedBills', () => {
  it('reads a bill written by the current Billing screen', () => {
    const { customers, bills, skipped } = parseSavedBills([legacyBill()]);

    expect(skipped).toEqual([]);
    expect(customers).toEqual([{ name: 'Raju Kumar', normalizedName: 'raju kumar' }]);

    const bill = bills[0];
    expect(bill.normalizedName).toBe('raju kumar');
    expect(bill.billDate).toBe('2026-07-24');
    expect(bill.mode).toBe('tmt');
    expect(bill.ownVehicle).toBe(true);
    expect(bill.status).toBe('active');
    expect(formatMoney(bill.grandTotal)).toBe('₹48,400');
    expect(formatMoney(bill.itemsTotal)).toBe('₹38,400');
    expect(formatMoney(bill.freight)).toBe('₹1,500');
  });

  it('keeps items + labour + freight + old balance equal to the printed grand total', () => {
    const { bills } = parseSavedBills([legacyBill()]);
    const b = bills[0];
    expect(b.itemsTotal + b.labourTotal + b.freight + b.oldBalance).toBe(b.grandTotal);
    // 48,400 − 38,400 items − 1,500 freight
    expect(formatMoney(b.labourTotal)).toBe('₹8,500');
  });

  it('never derives a negative labour total when entries exceed the printed total', () => {
    const { bills } = parseSavedBills([
      legacyBill({ amount: '1000.00', freight: '0', entries: [{ type: '8 mm', amount: 5000 }] }),
    ]);
    expect(bills[0].labourTotal).toBe(0);
  });

  it('reads the share-path bill, which omits freight and ownVehicle', () => {
    const bill = legacyBill();
    delete (bill as Record<string, unknown>).freight;
    delete (bill as Record<string, unknown>).ownVehicle;

    const { bills, skipped } = parseSavedBills([bill]);
    expect(skipped).toEqual([]);
    // A MISSING ownVehicle counts as the shop's own vehicle, because the old
    // vehicle screen filtered `ownVehicle !== false`. Treating it as "hired"
    // would drop these bills out of the truck's freight on upgrade.
    expect(bills[0].ownVehicle).toBe(true);
    expect(bills[0].freight).toBe(0);
  });

  it('only excludes a bill from the truck when ownVehicle is explicitly false', () => {
    const { bills } = parseSavedBills([
      legacyBill({ ownVehicle: false }),
      legacyBill({ ownVehicle: true }),
    ]);
    expect(bills[0].ownVehicle).toBe(false);
    expect(bills[1].ownVehicle).toBe(true);
  });

  it('groups differently-cased spellings onto one customer', () => {
    const { customers, bills } = parseSavedBills([
      legacyBill({ name: 'Raju Kumar' }),
      legacyBill({ name: 'raju kumar' }),
      legacyBill({ name: '  Raju   Kumar ' }),
    ]);

    expect(customers).toHaveLength(1);
    expect(bills.every(b => b.normalizedName === 'raju kumar')).toBe(true);
  });

  it('converts entry inputs without float drift', () => {
    const { bills } = parseSavedBills([legacyBill()]);
    const item = bills[0].items[0];

    expect(item.bharis).toBe(10);
    expect(item.weightGrams).toBe(1250500); // 1250.5 kg, exact
    expect(formatMoney(item.rate!, { paise: true })).toBe('₹56.50');
    expect(formatMoney(item.amount)).toBe('₹38,400');
    expect(item.position).toBe(0);
  });

  it('parks a nameless bill on a placeholder rather than dropping the money', () => {
    const { customers, bills, skipped } = parseSavedBills([legacyBill({ name: '' })]);
    expect(skipped).toEqual([]);
    expect(customers[0].name).toBe(UNKNOWN_CUSTOMER);
    expect(formatMoney(bills[0].grandTotal)).toBe('₹48,400');
  });

  it('reports unreadable rows instead of throwing or silently dropping them', () => {
    const { bills, skipped } = parseSavedBills([
      legacyBill(),
      legacyBill({ amount: 'abc' }),
      legacyBill({ date: null, timestamp: null }),
      null,
      'nonsense',
    ]);

    expect(bills).toHaveLength(1);
    expect(skipped).toHaveLength(4);
    expect(skipped.map(s => s.reason)).toEqual([
      'unreadable amount',
      'unreadable date',
      'not an object',
      'not an object',
    ]);
  });

  it('falls back to the timestamp when the date is missing', () => {
    const { bills } = parseSavedBills([legacyBill({ date: undefined })]);
    expect(bills[0].billDate).toBe(formatIsoDate(new Date(1753300000000)));
  });

  it('handles a missing or non-array savedBills key', () => {
    expect(parseSavedBills(null)).toEqual({ customers: [], bills: [], skipped: [] });
    expect(parseSavedBills([])).toEqual({ customers: [], bills: [], skipped: [] });
    expect(parseSavedBills({ nope: true }).skipped[0].reason).toBe('not an array');
  });

  it('defaults an unknown mode to tmt and an unknown status to active', () => {
    const { bills } = parseSavedBills([legacyBill({ mode: 'steel', status: 'weird' })]);
    expect(bills[0].mode).toBe('tmt');
    expect(bills[0].status).toBe('active');
  });
});

describe('parseLedger', () => {
  it("imports legacy type:'given' rows as money RECEIVED by the shop", () => {
    // ledger.tsx:111 sums exactly these rows as "total paid", so 'given' means
    // the customer paid. Reading it literally would flip every balance.
    const { payments, skipped } = parseLedger('Raju Kumar', [
      { id: 1, type: 'given', date: '2026-07-20', amount: 5000, timestamp: 1753000000000 },
    ]);

    expect(skipped).toEqual([]);
    expect(payments[0].direction).toBe('received');
    expect(payments[0].normalizedName).toBe('raju kumar');
    expect(payments[0].paidOn).toBe('2026-07-20');
    expect(formatMoney(payments[0].amount)).toBe('₹5,000');
  });

  it('treats a negative stored amount as money paid back out', () => {
    const { payments } = parseLedger('Raju Kumar', [
      { id: 2, type: 'given', date: '2026-07-21', amount: -1200, timestamp: 1 },
    ]);
    expect(payments[0].direction).toBe('given');
    expect(formatMoney(payments[0].amount)).toBe('₹1,200');
  });

  it('reports unreadable payment rows', () => {
    const { payments, skipped } = parseLedger('Raju Kumar', [
      { id: 1, type: 'given', date: '2026-07-20', amount: 5000 },
      { id: 2, type: 'given', date: '2026-07-20', amount: 0 },
      { id: 3, type: 'given', date: 'not-a-date', amount: 500 },
      42,
    ]);

    expect(payments).toHaveLength(1);
    expect(skipped.map(s => s.reason)).toEqual([
      'unreadable amount',
      'unreadable date',
      'not an object',
    ]);
  });

  it('handles an empty or missing ledger', () => {
    expect(parseLedger('Raju', []).payments).toEqual([]);
    expect(parseLedger('Raju', null).skipped).toEqual([]);
  });
});

describe('toIsoDate', () => {
  it('accepts what the app writes and the formats around it', () => {
    expect(toIsoDate('2026-07-24')).toBe('2026-07-24');
    expect(toIsoDate('24-07-2026')).toBe('2026-07-24'); // getDisplayDate() format
    expect(toIsoDate(null, 1753300000000)).toBe(formatIsoDate(new Date(1753300000000)));
    expect(toIsoDate(null)).toBeNull();
    expect(toIsoDate('rubbish')).toBeNull();
  });

  it('uses local time, so a late-evening bill keeps its own date', () => {
    const lateEvening = new Date(2026, 6, 24, 23, 30);
    expect(formatIsoDate(lateEvening)).toBe('2026-07-24');
  });
});
