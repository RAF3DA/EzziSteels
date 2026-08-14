import {
  addMoney,
  ceilToRupee,
  formatMoney,
  formatMoneyCompact,
  fromRupees,
  multiplyMoney,
  paise,
  parseMoney,
  parseMoneyOr0,
  subtractMoney,
  toRupees,
  ZERO,
} from '../money';

describe('parseMoney', () => {
  it('reads plain and decimal rupees', () => {
    expect(parseMoney('1234')).toBe(123400);
    expect(parseMoney('1234.5')).toBe(123450);
    expect(parseMoney('1234.56')).toBe(123456);
  });

  it('reads grouped and symbol-prefixed input, which parseFloat got wrong', () => {
    // The legacy code did parseFloat("1,234.00") === 1 and silently billed ₹1.
    expect(parseMoney('1,234.00')).toBe(123400);
    expect(parseMoney('₹ 12,34,567')).toBe(123456700);
  });

  it('returns null for input it cannot read, instead of guessing zero', () => {
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('   ')).toBeNull();
    expect(parseMoney('abc')).toBeNull();
    expect(parseMoney('12.3.4')).toBeNull();
    expect(parseMoney(null)).toBeNull();
    expect(parseMoney(undefined)).toBeNull();
    expect(parseMoney(NaN)).toBeNull();
  });

  it('falls back to zero only where the caller opts in', () => {
    expect(parseMoneyOr0('')).toBe(0);
    expect(parseMoneyOr0('45')).toBe(4500);
  });
});

describe('arithmetic', () => {
  it('adds without float drift', () => {
    // 0.1 + 0.2 in rupees-as-float is 0.30000000000000004.
    const sum = addMoney(fromRupees(0.1), fromRupees(0.2));
    expect(sum).toBe(30);
    expect(formatMoney(sum, { paise: true })).toBe('₹0.30');
  });

  it('stays exact over many additions', () => {
    let total = ZERO;
    for (let i = 0; i < 1000; i++) total = addMoney(total, fromRupees(0.01));
    expect(total).toBe(1000);
  });

  it('subtracts and multiplies', () => {
    expect(subtractMoney(fromRupees(500), fromRupees(120.5))).toBe(37950);
    expect(multiplyMoney(fromRupees(56.5), 12.5)).toBe(70625);
  });

  it('rounds a bill up to the whole rupee, as the shop has always billed', () => {
    expect(ceilToRupee(paise(123401))).toBe(123500);
    expect(ceilToRupee(paise(123400))).toBe(123400);
  });

  it('converts back to rupees for display and charts', () => {
    expect(toRupees(paise(123456))).toBe(1234.56);
  });

  it('rejects a non-integer paise value rather than storing it', () => {
    expect(() => paise(12.5)).toThrow();
  });
});

describe('formatMoney', () => {
  it('uses Indian grouping', () => {
    expect(formatMoney(fromRupees(1234))).toBe('₹1,234');
    expect(formatMoney(fromRupees(12345))).toBe('₹12,345');
    expect(formatMoney(fromRupees(123456))).toBe('₹1,23,456');
    expect(formatMoney(fromRupees(12345678))).toBe('₹1,23,45,678');
  });

  it('hides .00 unless asked, and always shows real paise', () => {
    expect(formatMoney(fromRupees(1200))).toBe('₹1,200');
    expect(formatMoney(fromRupees(1200), { paise: true })).toBe('₹1,200.00');
    expect(formatMoney(paise(120050))).toBe('₹1,200.50');
    expect(formatMoney(paise(120005))).toBe('₹1,200.05');
  });

  it('handles sign and symbol options', () => {
    expect(formatMoney(fromRupees(-500))).toBe('-₹500');
    expect(formatMoney(fromRupees(500), { signed: true })).toBe('+₹500');
    expect(formatMoney(fromRupees(500), { symbol: false })).toBe('500');
    expect(formatMoney(ZERO)).toBe('₹0');
  });

  it('compacts large figures for stat tiles', () => {
    expect(formatMoneyCompact(fromRupees(45300))).toBe('₹45.3K');
    expect(formatMoneyCompact(fromRupees(120000))).toBe('₹1.2L');
    expect(formatMoneyCompact(fromRupees(15000000))).toBe('₹1.5Cr');
    expect(formatMoneyCompact(fromRupees(950))).toBe('₹950');
  });
});
