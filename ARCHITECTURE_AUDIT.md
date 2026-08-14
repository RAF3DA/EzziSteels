# Billing App — Architecture Audit & Rewrite Plan

**Date:** 27 Jul 2026
**Stack found:** React Native 0.80.1 · React 19.1 · TypeScript 5.0 · react-native-paper 5 · React Navigation 7 · AsyncStorage
**Size:** ~6,200 lines across 13 root-level `.tsx` files. No `src/`. No tests beyond the RN starter.

---

## 1. What the app actually does

| Screen | File | Lines | Purpose |
|---|---|---|---|
| Billing (Home) | `home.tsx` | 1,107 | Create a bill: customer, date, line items in 3 modes (TMT / Cement / Hardware), labour, freight, old balance → generate PDF, print, share, save |
| History | `history.tsx` | 1,492 | All saved bills grouped by customer; search; rename; merge duplicate customers; record payments; archive |
| Sales | `sales.tsx` | 1,161 | Charts & totals by date range and product category |
| Ledger | `ledger.tsx` | 683 | Per-customer statement: bills vs payments, due balance, AI follow-up message, print |
| Vehicle | `vehicle.tsx` | 612 | Truck EMI tracker — trips, freight, fuel/repair/toll expenses, demo vs live mode |
| Purchase | `purchase.tsx` | 31 | "Coming Soon" stub, but occupies a tab |
| AI Orders | `AIOrders.tsx` | 104 | Parse free-text order via GPT (not wired into the tab bar) |
| — | `rajhome.tsx` | 851 | **Dead duplicate of `home.tsx`**, diverged. Not imported anywhere. |
| — | `test.tsx`, `customername.tsx` | 0 | Empty files |

### Data model (all AsyncStorage JSON blobs)

```
savedBills          → Bill[]  { name, date, amount:"1234.00", freight, ownVehicle,
                                pdfUri, timestamp, entries[], mode, status }
ledger-{name}       → Payment[] { id, type:'given', date, amount, timestamp }
archivedBills       → legacy, migrated into savedBills.status
skippedGroups       → dismissed merge suggestions
vehicleSimTrips / vehicleLiveExpenses / vehicleLive / vehicleGoLiveMonth
```

---

## 2. Critical issues

### 🔴 P0 — fix immediately, independent of the rewrite

**1. Live OpenAI API key committed in source.**
`claude.tsx` line 2 contains a working `sk-proj-...` key. It ships inside the APK; anyone can extract it and spend your money. **Revoke this key today.** AI calls must go through a small backend, or the feature gets dropped.

**2. Ledger payments can be written to a key nobody reads.**
Payments are stored under `ledger-${customerName}`, but the casing is inconsistent across the codebase:

- `ledger.tsx:42,62` — reads/writes the **raw** name from the nav param
- `history.tsx` — writes `ledger-${targetName.toLowerCase()}` and `ledger-${newCustomerName.toLowerCase()}`

A payment recorded from History for `"Raju Kumar"` lands in `ledger-raju kumar`. The Ledger screen opened for `"Raju Kumar"` reads `ledger-Raju Kumar` — empty. **Customers appear to still owe money they have already paid.** This is a live correctness bug in the money path.

**3. `MANAGE_EXTERNAL_STORAGE` will block Play Store release.**
Declared in `AndroidManifest.xml`. Google restricts this to file managers; a billing app will be rejected. `requestLegacyExternalStorage` is also a no-op on Android 11+. Needs scoped storage / MediaStore, or app-private dirs + the share sheet.

**4. AsyncStorage will hit its ceiling.**
Every bill — including its full `entries[]` array — lives in a **single** `savedBills` JSON string. Android AsyncStorage defaults to a 6 MB database. For a shop billing daily this fills up, and writes then fail **silently**. Data loss is a matter of time, not chance.

### 🟠 P1 — architectural

**5. There is no Customer entity.**
Customers exist only as a free-text `name` string repeated on every bill. Everything downstream pays for this:

- `history.tsx` carries ~130 lines of hand-written **Jaro-Winkler + Levenshtein** fuzzy matching to guess whether "Raju" and "raju kumar" are the same person
- plus a merge-suggestion dialog, a "skipped groups" persistence layer, and rename-cascade logic that has to rewrite every bill and move ledger keys

A `customers` table with stable IDs deletes all of that code and the entire class of bug with it.

**6. Money is stored as formatted strings and parsed back with floats.**
`amount: grandTotal.toFixed(2)` → `parseFloat(b.amount)` in a dozen places. Rounding drift, and `"1,234"` would silently become `1`.

**7. No stable IDs.** Bills are identified by `timestamp`. Two bills saved in the same millisecond collide, and deletes match on it.

**8. 1-second polling loop.** `TMTBillingApp.tsx:70` runs `setInterval(fetchCount, 1000)` forever, JSON-parsing the whole bill array every tick — just to render a number in a tab label. Battery drain and jank.

**9. The invoice PDF template is duplicated 4 times.** `generatePDF` and `sharePDF` in `home.tsx`, and both again in `rajhome.tsx` — ~120 lines of inline HTML each, already diverged (A4 vs A5, different summary rows). Every fix has to be made four times.

**10. Business rules are buried in JSX.** ₹20/bhari labour, ₹17,100 EMI, ₹50/trip driver rate, and the three mode-dependent amount formulas all sit inline in components. Untestable, unchangeable without archaeology, and impossible for you to edit without a rebuild.

**11. Duplicate providers.** `PaperProvider` is mounted in both `App.tsx` and `TMTBillingApp.tsx`; `GestureHandlerRootView` sits below the app root rather than at it.

### 🟡 P2 — quality & design

**12. 69 distinct hardcoded hex colors, no theme.** `themeColor` is defined three different ways in three files (`#e30981`, `#6C5CE7`, mode-derived). In `home.tsx` it is referenced at line 96 *before* its declaration at line 137 — a temporal-dead-zone crash waiting for whoever first uses that `theme` object.

**13. Effectively untyped.** Only `vehicle.tsx` declares types. No shared `Bill`, `Customer`, `Payment`, or `LineItem` type exists, so nothing is checked across the 6,000 lines that move money around.

**14. Real warnings suppressed.** `home.tsx:35` uses `LogBox.ignoreLogs` to hide "Text strings must be rendered within a `<Text>`" and missing-key warnings instead of fixing them.

**15. No error boundaries, loading states, or empty states.** Failures surface as `Alert.alert` or nothing at all.

---

## 3. Target architecture

```
src/
  app/
    App.tsx                    ← single provider root
    navigation/
      RootNavigator.tsx
      TabNavigator.tsx
      routes.ts                ← typed route params (no more untyped route.params)
  core/
    db/
      schema.ts                ← SQLite tables + indexes
      migrations/
        001_initial.ts
        002_import_asyncstorage.ts   ← one-time, non-destructive import of live data
    models/
      money.ts                 ← Paise branded int type, format/parse helpers
      customer.ts  bill.ts  payment.ts  vehicle.ts
    repositories/
      customerRepo.ts  billRepo.ts  paymentRepo.ts  vehicleRepo.ts
    services/
      pricing.ts               ← every ₹ formula, pure functions, unit tested
      invoice/
        template.ts            ← ONE invoice template
        render.ts  print.ts  share.ts
    config/
      rates.ts                 ← EMI, labour rate, driver rate → editable in Settings
  design/
    theme.ts  typography.ts  spacing.ts
    components/                ← Screen, Card, MoneyText, NumberPad, PrimaryButton,
                                 StatTile, ListRow, EmptyState, ConfirmSheet
  features/
    billing/  customers/  history/  reports/  vehicle/  settings/
  state/
    useBillDraft.ts  useSettings.ts        ← Zustand slices
```

### Decisions

| Area | Choice | Why |
|---|---|---|
| Storage | **SQLite** (`op-sqlite`) | Removes the 6 MB cliff, gives real queries and **transactions** — a payment and its balance update become atomic. The single change that makes this app robust. |
| Identity | `customers` table, UUID PKs | Deletes ~200 lines of fuzzy matching + merge UI permanently |
| Money | Integer **paise**, branded type | No float drift; `₹` formatting only at the display edge |
| State | **Zustand** + repositories | Right size — Redux is overkill, bare Context over-renders |
| Migration | Additive, reversible | Existing AsyncStorage data is imported, **not deleted**, until you confirm the new build is correct |

### Design direction — built for local shop owners

Users are non-technical, often on mid-range phones, frequently in daylight, mixing Hindi and English.

- **Light theme by default**, high contrast — dark UI is unreadable in sun
- **Money is the biggest thing on screen.** Totals in large tabular numerals
- **56dp minimum touch targets** (above the 48dp default) — thumbs, not styluses
- **One accent color**, not three mode-dependent ones. Modes become a labeled segmented control, not a color change
- **Icons always paired with text labels** — never icon-only
- **Bilingual labels** where it matters (the invoice already prints Hindi)
- Big **numeric keypad** for amounts instead of the system keyboard
- Destructive actions confirm; every list has a real empty state

---

## 4. Sequence

| # | Step | Ships |
|---|---|---|
| 0 | Revoke API key · fix ledger casing bug · remove dead files | Same day, no visual change |
| 1 | Design system + theme + component library | Visible on first screen |
| 2 | SQLite schema + repositories + AsyncStorage import | Invisible, load-bearing |
| 3 | `pricing.ts` extracted from JSX, with unit tests | Invisible |
| 4 | **Billing screen** rebuilt | ✅ checkpoint |
| 5 | **Customers + Ledger** rebuilt (fuzzy-match code deleted) | ✅ checkpoint |
| 6 | **History** rebuilt | ✅ checkpoint |
| 7 | **Reports** (was Sales) rebuilt | ✅ checkpoint |
| 8 | **Vehicle** rebuilt, rates moved to Settings | ✅ checkpoint |
| 9 | Settings screen · storage permission fix · release build | ✅ checkpoint |

Each checkpoint = built, run on the emulator, screenshotted, reviewed before the next starts.

---

## 5. Emulator control — what is and isn't possible

**`AlexGladkov/claude-in-mobile`** — ✅ recommended. An MCP server that drives Android over ADB: screenshots, taps, typing, UI-tree dumps, app install/launch, logcat, plus visual-regression baselines and accessibility audits. Windows install is documented. This is what closes the "see the app for yourself" loop.

Caveats, stated plainly: it is third-party (~300 stars, not audited by Anthropic) and it executes ADB/shell commands on your machine. It also has to run **on your Windows machine**, not in my sandbox, since that is where ADB and the emulator live.

**`dpconde/claude-android-skill`** — ❌ not applicable. It teaches native Kotlin + Jetpack Compose + Hilt + Room + multi-module Gradle. This app is React Native. Adopting it would mean a ground-up Kotlin rewrite that discards the working PDF, print, and share code.

**My sandbox cannot run an emulator** — no Android SDK, no `/dev/kvm`, no display. It *can* run TypeScript checks, ESLint, Jest, and Metro bundling, which catches most bugs before a build is ever attempted.

**Working loop:** I edit code → build runs on your machine → `claude-in-mobile` screenshots the emulator → I look at the result and iterate.
