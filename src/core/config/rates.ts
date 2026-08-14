// src/core/config/rates.ts
//
// Every rate the shop charges, in one place.
//
// These were hardcoded inside JSX: ₹20/bhari appeared twice as the literal `20`
// in home.tsx's labour lines, ₹17,100 as `const EMI` in vehicle.tsx, ₹50/trip as
// `DRIVER_RATE_PER_TRIP`. Changing any of them meant finding the literal and
// shipping a new APK. They are values now so Settings can edit them (step 9) and
// so the pricing tests can pin them.

import { fromRupees, type Paise } from '../models/money';

export type Rates = {
  /** Charged per bhari for loading, and again for unloading when it applies. */
  labourPerBhari: Paise;
  /** The truck's monthly instalment. */
  vehicleEmiPerMonth: Paise;
  /** Paid to the driver for each delivery trip. */
  driverPerTrip: Paise;
};

export const DEFAULT_RATES: Rates = {
  labourPerBhari: fromRupees(20),
  vehicleEmiPerMonth: fromRupees(17100),
  driverPerTrip: fromRupees(50),
};

/**
 * TMT bar sizes. Only these attract labour — a bag of cement or a coil of binding
 * wire is not a "bhari", so the old screen filtered on exactly this list before
 * charging for loading.
 */
export const TMT_TYPES = ['6 mm', '8 mm', '10 mm', '12 mm', '16 mm', '20 mm', '25 mm'] as const;

export const CEMENT_TYPES = [
  'Wonder',
  'MyCem',
  'JK Super',
  'Ambuja',
  'Uttam',
  'Pioneer',
  'Shree',
  'UltraTech',
  'DuraGuard',
  'MPBirla',
] as const;

export const HARDWARE_TYPES = ['B/W', 'Keel', 'Tape', 'Block', 'WaterProof'] as const;

/**
 * Letterheads the invoice can print under.
 *
 * ⚠️ The shop asked for the CHOICE to be removed from the billing screen and for
 * everything to go out under Quotation, so `DEFAULT_BILL_HEADER` is what every
 * new bill now uses and the picker is gone. The other two are kept here, and
 * `invoice/template.ts` still renders whichever a bill was saved with — bills
 * already issued under "Moira TMT" or "Z&H Steels" must keep their own
 * letterhead when they are reprinted. Putting the picker back is a few lines.
 */
export const BILL_HEADERS = ['Moira TMT', 'Z&H Steels', 'Quotations'] as const;

export const DEFAULT_BILL_HEADER = 'Quotations';

/**
 * The places the shop delivers to.
 *
 * A fixed list rather than free text, for the same reason customers became a
 * table: typed by hand, "Mhow", "mhow" and "MHOW" are three destinations, and
 * the Vehicle screen then reports three delivery runs where there were three
 * trips to one place. Add to this list as the shop starts covering new ground.
 *
 * Still OPTIONAL — most counter sales are carried away by the customer, and
 * bills written before this existed have no location at all.
 */
/*
 * ⚠️ ONE SPELLING PER PLACE. That is the whole point of the list.
 *
 * The shop's own list arrived with three that already existed under a different
 * spelling, and keeping both would have recreated by hand exactly what free text
 * used to do by accident — two rows on the Vehicle screen for one village:
 *
 *   Bargonda   → Badgonda     (the shop's spelling wins)
 *   Dongargoan → Dongergaon   (the shop's spelling wins)
 *   Gawli Palasia             (same place, only the capital P differed)
 *
 * Nothing is lost by dropping the old spellings: a bill already carrying one is
 * still shown and still saved, because the field accepts anything typed and
 * `locationMatches` never filters out what a bill already says.
 *
 * Title Case throughout, so a list of two dozen entries reads as one list.
 * Alphabetical, because with this many the field is searched rather than scanned.
 */
export const DELIVERY_LOCATIONS = [
  'Ambachandan',
  'Ashapura',
  'Badgonda',
  'Bassipipri',
  'Bhatkhedi',
  'Borekhedi',
  'Dongergaon',
  'Gawli Palasia',
  'Gujerkheda',
  'Harniyakhedi',
  'Harsola Bhagora',
  'Jamli Jamnia',
  'Khan Colony',
  'Kishanganj',
  'Koderia',
  'Malviya Nagar',
  'Mhow',
  'Mhow Gaon',
  'Mhow Market',
  'Naya Mhow',
  'Patalpani',
  'Samarth Park',
  'Sutarkhedi',
] as const;

/** Whether an item type attracts loading/unloading labour. */
export function attractsLabour(type: string): boolean {
  return (TMT_TYPES as readonly string[]).includes(type);
}

export function typesForMode(mode: 'tmt' | 'cement' | 'hardware'): readonly string[] {
  switch (mode) {
    case 'cement':
      return CEMENT_TYPES;
    case 'hardware':
      return HARDWARE_TYPES;
    default:
      return TMT_TYPES;
  }
}

/** The type a fresh line starts on, per mode — matches what the old screen reset to. */
export function defaultTypeForMode(mode: 'tmt' | 'cement' | 'hardware'): string {
  return typesForMode(mode)[0];
}
