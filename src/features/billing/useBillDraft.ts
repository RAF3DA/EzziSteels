// src/features/billing/useBillDraft.ts
//
// The bill being written. All the arithmetic lives in core/services/pricing.ts —
// this only holds what the user has typed and hands it over.

import { useCallback, useMemo, useState } from 'react';

import { defaultTypeForMode, DEFAULT_BILL_HEADER, DEFAULT_RATES } from '../../core/config/rates';
import { parseMoney, type Paise } from '../../core/models/money';
import type { BillMode, BillWithItems } from '../../core/models/types';
import { billTotals, lineAmount, validateLine, type PricedLine } from '../../core/services/pricing';

/** The item row, held as raw text because that is what the user is mid-way through typing. */
export type DraftEntry = {
  type: string;
  bharis: string;
  weight: string;
  rate: string;
};

function emptyEntry(mode: BillMode): DraftEntry {
  return { type: defaultTypeForMode(mode), bharis: '', weight: '', rate: '' };
}

/** Weight text in kg → grams. Blank is "not given", not zero. */
function toGrams(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const kg = Number(trimmed.replace(/,/g, ''));
  return Number.isFinite(kg) ? Math.round(kg * 1000) : null;
}

function toCount(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const n = Number(trimmed.replace(/,/g, ''));
  return Number.isFinite(n) ? Math.round(n) : null;
}

export function useBillDraft() {
  /** Set when an existing bill is being edited rather than a new one created. */
  const [editingBillId, setEditingBillId] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState('');
  /** The customer's mobile, for WhatsApp reminders. Required on a new bill. */
  const [phone, setPhone] = useState('');
  const [date, setDate] = useState(() => new Date());
  const [header, setHeader] = useState<string>(DEFAULT_BILL_HEADER);
  const [mode, setModeState] = useState<BillMode>('tmt');
  const [lines, setLines] = useState<PricedLine[]>([]);
  const [entry, setEntry] = useState<DraftEntry>(() => emptyEntry('tmt'));
  const [freight, setFreight] = useState<Paise | null>(null);
  const [oldBalance, setOldBalance] = useState<Paise | null>(null);
  /** Where the goods are going. Free text; blank means it was not recorded. */
  const [location, setLocation] = useState('');
  const [unloading, setUnloading] = useState(false);
  /**
   * Own truck or hired tempo — and `null` until the shop says which.
   *
   * ⚠️ It used to default to `true`, matching the old screen. The shop asked for
   * the default to go, and they are right: this decides whether the run counts
   * towards the truck's EMI and whether the driver is paid for it, and a default
   * means the commonest way to get that wrong is to never look at it. A bill
   * cannot be saved until this is answered.
   */
  const [ownVehicle, setOwnVehicle] = useState<boolean | null>(null);

  const entryInput = useMemo(
    () => ({
      type: entry.type,
      bharis: toCount(entry.bharis),
      weightGrams: toGrams(entry.weight),
      rate: parseMoney(entry.rate),
    }),
    [entry],
  );

  /** What the line currently in progress would come to, or null if it is not addable yet. */
  const pendingAmount = useMemo(() => lineAmount(mode, entryInput), [mode, entryInput]);
  const pendingError = useMemo(() => validateLine(mode, entryInput), [mode, entryInput]);

  const totals = useMemo(
    () => billTotals(lines, { freight: freight ?? undefined, oldBalance: oldBalance ?? undefined, unloading }),
    [lines, freight, oldBalance, unloading],
  );

  /**
   * Switching mode resets the item row to that mode's first type, exactly as the
   * old screen did. Lines already added are kept — the old screen kept them too,
   * and the bill's own `mode` is just what it was last saved under.
   */
  const setMode = useCallback((next: BillMode) => {
    setModeState(next);
    setEntry(emptyEntry(next));
  }, []);

  const updateEntry = useCallback((patch: Partial<DraftEntry>) => {
    setEntry(current => ({ ...current, ...patch }));
  }, []);

  /** Add the current row. No-op when it is incomplete, as before. */
  const addLine = useCallback((): boolean => {
    const amount = lineAmount(mode, entryInput);
    if (amount === null) return false;

    setLines(current => [
      ...current,
      {
        type: entryInput.type,
        bharis: entryInput.bharis,
        weightGrams: entryInput.weightGrams,
        rate: entryInput.rate,
        amount,
      },
    ]);
    // Keeps the type, clears the numbers — the old screen reset to the mode's
    // default type; keeping the chosen size is faster for a bulk entry of one size.
    setEntry(current => ({ type: current.type, bharis: '', weight: '', rate: '' }));
    return true;
  }, [mode, entryInput]);

  /** The line just removed, kept so it can be put back in its original place. */
  const [removed, setRemoved] = useState<{ line: PricedLine; index: number } | null>(null);

  const removeLine = useCallback((index: number) => {
    setLines(current => {
      const line = current[index];
      if (line !== undefined) setRemoved({ line, index });
      return current.filter((_, i) => i !== index);
    });
  }, []);

  /** Put the last removed line back where it was. */
  const undoRemove = useCallback(() => {
    setRemoved(current => {
      if (current === null) return null;
      setLines(lines => {
        const next = [...lines];
        next.splice(Math.min(current.index, next.length), 0, current.line);
        return next;
      });
      return null;
    });
  }, []);

  const clearRemoved = useCallback(() => setRemoved(null), []);

  /**
   * Load a saved bill for editing.
   *
   * Labour is deliberately NOT recomputed at today's rate — the bill keeps the
   * labour it was billed with, so a rate change in Settings never rewrites a past
   * invoice. `unloading` is inferred: labour is charged once for loading and again
   * for unloading, so a total of more than one times the per-bhari charge means
   * unloading was on.
   */
  const loadBill = useCallback(
    (bill: BillWithItems, customer: string, customerPhone: string) => {
      setEditingBillId(bill.id);
      setCustomerName(customer);
      setPhone(customerPhone);
      setDate(new Date(`${bill.billDate}T00:00:00`));
      // A saved bill keeps the letterhead it was ISSUED under, even though new
      // bills no longer offer the choice — reprinting must not restyle history.
      setHeader(bill.header ?? DEFAULT_BILL_HEADER);
      setModeState(bill.mode);
      setLines(
        bill.items.map(item => ({
          type: item.type,
          bharis: item.bharis,
          weightGrams: item.weightGrams,
          rate: item.rate,
          amount: item.amount,
        })),
      );
      setEntry(emptyEntry(bill.mode));
      setFreight(bill.freight === 0 ? null : bill.freight);
      setLocation(bill.location ?? '');
      setOldBalance(bill.oldBalance === 0 ? null : bill.oldBalance);
      setOwnVehicle(bill.ownVehicle);
      setRemoved(null);

      const bharis = bill.items.reduce((sum, item) => sum + (item.bharis ?? 0), 0);
      const singleLabour = bharis * DEFAULT_RATES.labourPerBhari;
      setUnloading(singleLabour > 0 && bill.labourTotal > singleLabour);
    },
    [],
  );

  const clearAll = useCallback(() => {
    setEditingBillId(null);
    setCustomerName('');
    setPhone('');
    setHeader(DEFAULT_BILL_HEADER);
    setDate(new Date());
    setLines([]);
    setRemoved(null);
    setEntry(emptyEntry(mode));
    setFreight(null);
    setLocation('');
    setOldBalance(null);
    setUnloading(false);
    setOwnVehicle(null);
  }, [mode]);

  return {
    editingBillId,
    loadBill,
    customerName,
    setCustomerName,
    phone,
    setPhone,
    date,
    setDate,
    header,
    setHeader,
    mode,
    setMode,
    lines,
    entry,
    updateEntry,
    pendingAmount,
    pendingError,
    addLine,
    removeLine,
    removed,
    undoRemove,
    clearRemoved,
    freight,
    setFreight,
    location,
    setLocation,
    oldBalance,
    setOldBalance,
    unloading,
    setUnloading,
    ownVehicle,
    setOwnVehicle,
    totals,
    clearAll,
  };
}

export type BillDraft = ReturnType<typeof useBillDraft>;
