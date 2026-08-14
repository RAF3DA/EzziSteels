// src/core/storage/ledgerKey.ts
//
// Single source of truth for customer-ledger AsyncStorage keys.
//
// WHY THIS EXISTS
// ---------------
// Ledger keys used to be built inline as `ledger-${customerName}` in 19 different
// places, with inconsistent casing:
//
//   ledger.tsx  wrote  `ledger-${customerName}`                  ("Raju Kumar")
//   history.tsx wrote  `ledger-${name.toLowerCase()}`            ("raju kumar")
//
// So a payment recorded on the History screen landed in a different key than the
// one the Ledger screen reads. Customers appeared to still owe money they had
// already paid. Every ledger key must now go through ledgerKey().

import AsyncStorage from '@react-native-async-storage/async-storage';

import { normalizeCustomerName } from '../models/customerName';

export const LEDGER_PREFIX = 'ledger-';

/** Canonical storage key for a customer's ledger. Case- and whitespace-insensitive. */
export function ledgerKey(customerName: string): string {
  return LEDGER_PREFIX + normalizeCustomerName(customerName);
}

// Re-exported so the 19 existing call sites keep importing it from here. The
// implementation moved to core/models/customerName.ts so that pure code can use
// it without pulling in the AsyncStorage native module.
export { normalizeCustomerName };

export type LedgerTransaction = {
  id: number | string;
  type: 'given' | 'received';
  date: string;
  amount: number;
  timestamp: number;
};

export async function readLedger(customerName: string): Promise<LedgerTransaction[]> {
  try {
    const raw = await AsyncStorage.getItem(ledgerKey(customerName));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function writeLedger(
  customerName: string,
  transactions: LedgerTransaction[],
): Promise<void> {
  await AsyncStorage.setItem(ledgerKey(customerName), JSON.stringify(transactions));
}

export async function removeLedger(customerName: string): Promise<void> {
  await AsyncStorage.removeItem(ledgerKey(customerName));
}

/**
 * One-time repair for data already split across differently-cased keys.
 *
 * Finds every `ledger-*` key, groups them by their canonical form, merges the
 * transactions (deduplicated by id, newest first), writes the result to the
 * canonical key, and deletes the stragglers.
 *
 * Safe to run on every launch: once the data is canonical this is a no-op.
 * Returns the number of duplicate keys that were merged away.
 */
export async function repairLedgerKeys(): Promise<number> {
  const allKeys = await AsyncStorage.getAllKeys();
  const ledgerKeys = allKeys.filter(k => k.startsWith(LEDGER_PREFIX));

  // canonical key -> the raw keys that should collapse into it
  const groups = new Map<string, string[]>();
  for (const key of ledgerKeys) {
    const canonical = ledgerKey(key.slice(LEDGER_PREFIX.length));
    const bucket = groups.get(canonical);
    if (bucket) {
      bucket.push(key);
    } else {
      groups.set(canonical, [key]);
    }
  }

  let mergedCount = 0;

  for (const [canonical, rawKeys] of groups) {
    const isAlreadyClean = rawKeys.length === 1 && rawKeys[0] === canonical;
    if (isAlreadyClean) continue;

    const byId = new Map<string, LedgerTransaction>();

    for (const rawKey of rawKeys) {
      let transactions: LedgerTransaction[] = [];
      try {
        const stored = await AsyncStorage.getItem(rawKey);
        const parsed = stored ? JSON.parse(stored) : [];
        if (Array.isArray(parsed)) transactions = parsed;
      } catch {
        // Unparseable entry — skip it rather than losing the rest of the group.
        continue;
      }

      for (const tx of transactions) {
        // Fall back to a composite identity for legacy rows written without an id.
        const identity = String(tx?.id ?? `${tx?.timestamp}-${tx?.amount}-${tx?.type}`);
        if (!byId.has(identity)) byId.set(identity, tx);
      }
    }

    const merged = [...byId.values()].sort(
      (a, b) => (b?.timestamp ?? 0) - (a?.timestamp ?? 0),
    );

    await AsyncStorage.setItem(canonical, JSON.stringify(merged));

    for (const rawKey of rawKeys) {
      if (rawKey !== canonical) {
        await AsyncStorage.removeItem(rawKey);
        mergedCount++;
      }
    }
  }

  return mergedCount;
}
