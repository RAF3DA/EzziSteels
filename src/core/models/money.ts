// src/core/models/money.ts
//
// Money is stored and computed as an integer number of PAISE, never as a float
// and never as a formatted string.
//
// WHY
// ---
// The legacy screens store `amount: total.toFixed(2)` — a string — and read it
// back with `parseFloat(b.amount)` in a dozen places. That loses precision on
// repeated arithmetic, and a value that ever picks up a thousands separator
// ("1,234.00") silently parses as 1. Integer paise removes both failure modes:
// arithmetic is exact, and the rupee symbol / grouping only appears at the
// display edge, in formatMoney().

/** An integer count of paise. 100 paise = ₹1. Branded so a raw number cannot be passed by mistake. */
export type Paise = number & { readonly __paise: unique symbol };

const PAISE_PER_RUPEE = 100;

/** Wrap an already-integral paise count. Throws on non-integers — that means a bug upstream. */
export function paise(value: number): Paise {
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    throw new Error(`paise() expects an integer, got ${value}`);
  }
  return value as Paise;
}

export const ZERO: Paise = 0 as Paise;

/** Rupees (possibly fractional) → paise, rounded half-up. */
export function fromRupees(rupees: number): Paise {
  if (!Number.isFinite(rupees)) return ZERO;
  return Math.round(rupees * PAISE_PER_RUPEE) as Paise;
}

/** Paise → rupees as a float. For display and for handing to chart libraries only. */
export function toRupees(value: Paise): number {
  return value / PAISE_PER_RUPEE;
}

/**
 * Parse user input or legacy stored text into paise.
 *
 * Accepts "1234", "1,234.50", "₹ 1,234", "1234.5", " " and returns null for
 * anything it cannot read, so callers must decide what an empty field means
 * rather than silently getting 0.
 */
export function parseMoney(input: string | number | null | undefined): Paise | null {
  if (typeof input === 'number') {
    return Number.isFinite(input) ? fromRupees(input) : null;
  }
  if (input == null) return null;

  const cleaned = input.replace(/[₹,\s]/g, '');
  if (cleaned === '' || cleaned === '.' || cleaned === '-') return null;
  if (!/^-?\d*\.?\d*$/.test(cleaned)) return null;

  const rupees = Number(cleaned);
  return Number.isFinite(rupees) ? fromRupees(rupees) : null;
}

/** Same as parseMoney but treats unreadable input as zero. Use only where blank legitimately means ₹0. */
export function parseMoneyOr0(input: string | number | null | undefined): Paise {
  return parseMoney(input) ?? ZERO;
}

export function addMoney(...values: Paise[]): Paise {
  return values.reduce<number>((sum, v) => sum + v, 0) as Paise;
}

export function subtractMoney(a: Paise, b: Paise): Paise {
  return (a - b) as Paise;
}

/** Multiply money by a plain quantity (weight, bags, trips). Rounded half-up to the paisa. */
export function multiplyMoney(value: Paise, factor: number): Paise {
  if (!Number.isFinite(factor)) return ZERO;
  return Math.round(value * factor) as Paise;
}

export function negateMoney(value: Paise): Paise {
  return -value as Paise;
}

export function isZero(value: Paise): boolean {
  return value === 0;
}

/**
 * Round up to a whole rupee.
 *
 * The shop has always billed this way — `Math.ceil(rawAmount)` in home.tsx — so
 * the behaviour is preserved, just in one named place instead of inline in JSX.
 */
export function ceilToRupee(value: Paise): Paise {
  return (Math.ceil(value / PAISE_PER_RUPEE) * PAISE_PER_RUPEE) as Paise;
}

/** Indian digit grouping: 1234567 → "12,34,567" (last three, then pairs). */
function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3);
  return rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3;
}

export type FormatMoneyOptions = {
  /** Show the ₹ symbol. Default true. */
  symbol?: boolean;
  /** Always show paise. Default false — whole rupees print without ".00". */
  paise?: boolean;
  /** Prefix a "+" on positive values. Default false. */
  signed?: boolean;
};

/**
 * The only place a rupee amount becomes text. Indian grouping, tabular-friendly.
 *
 *   formatMoney(paise(123456))            → "₹1,234.56"
 *   formatMoney(paise(120000))            → "₹1,200"
 *   formatMoney(paise(-50000), {signed})  → "-₹500"
 */
export function formatMoney(value: Paise, options: FormatMoneyOptions = {}): string {
  const { symbol = true, paise: forcePaise = false, signed = false } = options;

  const negative = value < 0;
  const abs = Math.abs(value);
  const rupees = Math.floor(abs / PAISE_PER_RUPEE);
  const remainder = abs % PAISE_PER_RUPEE;

  let text = groupIndian(String(rupees));
  if (forcePaise || remainder !== 0) {
    text += '.' + String(remainder).padStart(2, '0');
  }
  if (symbol) text = '₹' + text;
  if (negative) text = '-' + text;
  else if (signed) text = '+' + text;

  return text;
}

/** Compact form for tight spaces: ₹1.2L, ₹45.3K. Never used on an invoice. */
export function formatMoneyCompact(value: Paise): string {
  const rupees = Math.abs(toRupees(value));
  const sign = value < 0 ? '-' : '';
  if (rupees >= 10000000) return `${sign}₹${(rupees / 10000000).toFixed(1)}Cr`;
  if (rupees >= 100000) return `${sign}₹${(rupees / 100000).toFixed(1)}L`;
  if (rupees >= 1000) return `${sign}₹${(rupees / 1000).toFixed(1)}K`;
  return formatMoney(value);
}
