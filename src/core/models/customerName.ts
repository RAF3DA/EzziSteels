// src/core/models/customerName.ts
//
// Customer-name identity, with no dependency on AsyncStorage, SQLite or React.
//
// This lives apart from storage/ledgerKey.ts so that pure logic — the legacy
// import, the repositories, anything under test — can compare names without
// loading a native module. ledgerKey.ts re-exports it, so the rule that every
// ledger key goes through ledgerKey() is unchanged.

/**
 * Canonical form of a customer name, for identity comparison only. NEVER display
 * this — it lower-cases the name, and the invoice must print what was typed.
 *
 *   "Raju Kumar" · "raju kumar" · "  Raju   Kumar " → "raju kumar"
 */
export function normalizeCustomerName(name: string): string {
  return (name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Whether two spellings refer to the same customer. */
export function isSameCustomer(a: string, b: string): boolean {
  return normalizeCustomerName(a) === normalizeCustomerName(b);
}
