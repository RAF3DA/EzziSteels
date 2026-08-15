# CLAUDE.md — Billing App

Handoff notes. Read this first, then read **`ARCHITECTURE_AUDIT.md`** in this
directory — it contains the full codebase audit, the target architecture, and the
9-step rewrite sequence. Do not start work before reading it.

---

## Do this first

### 1. Install the Software Mansion React Native skills

```
/plugin marketplace add software-mansion-labs/skills
/plugin install skills@swmansion
/reload-plugins
```

Repo: <https://github.com/software-mansion-labs/skills>

This is the most relevant tooling for this project. Software Mansion maintain
`react-native-reanimated`, `react-native-gesture-handler`, and `react-native-screens`
— **all three are already dependencies here**. The plugin ships:

- `react-native-best-practices` — animations, gestures, SVG, Reanimated 4, New Architecture patterns
- `radon-mcp` — Radon IDE's MCP tools: screenshots, logs, component tree, network inspection, app reload. This is the preferred way to see the app running, since it is purpose-built for React Native.

### 2. Optional — direct emulator control over ADB

<https://github.com/AlexGladkov/claude-in-mobile>

```
claude mcp add --transport stdio mobile -- cmd /c npx claude-in-mobile@latest
claude-in-mobile doctor
```

Gives screenshot / tap / type / UI-tree-dump / logcat against an emulator or
device. Use it if Radon IDE isn't set up. It is third party (~300 stars) and runs
ADB and shell commands locally — the user has been told this.

### 3. Ignore this one

<https://github.com/dpconde/claude-android-skill> — teaches native Kotlin + Compose
+ Hilt + Room. **This project is React Native.** Adopting it means a ground-up
Kotlin rewrite that discards working PDF, print, and share code. The user asked
about it; the answer is no.

---

## The project

React Native **0.80.1** · React **19.1** · TypeScript 5.0 · react-native-paper 5 ·
React Navigation 7 · AsyncStorage. Android-only in practice. Runs on **a single
tablet** in one shop — no multi-device sync, no server, no accounts.

A billing app for an Indian steel / cement / hardware business ("Moira TMT",
"Z&H Steels"). Users are **local businessmen, not technical**. They bill daily,
print to a small-format printer, share PDFs on WhatsApp, and track who owes money.
Invoices already print Hindi text.

### Screens

| Tab | File | Lines | Does |
|---|---|---|---|
| Home | `home.tsx` | 1,107 | Create a bill — 3 modes (TMT / Cement / Hardware), labour, freight, old balance → PDF, print, share, save |
| History | `history.tsx` | 1,492 | Bills grouped by customer, search, rename, merge duplicates, record payments, archive |
| Sales | `sales.tsx` | 1,161 | Charts and totals by date range and category |
| Purchase | `purchase.tsx` | 31 | "Coming Soon" stub that still occupies a tab |
| Vehicle | `vehicle.tsx` | 612 | Truck EMI tracker — trips, freight, expenses, demo vs live mode |
| (stack) | `ledger.tsx` | 683 | Per-customer statement, due balance, print |
| (unwired) | `AIOrders.tsx` | 104 | Free-text order parsing, not in the tab bar |

### Storage (all AsyncStorage JSON blobs)

```
savedBills     → Bill[] { name, date, amount:"1234.00", freight, ownVehicle,
                          pdfUri, timestamp, entries[], mode, status }
ledger-{name}  → Payment[] { id, type:'given', date, amount, timestamp }
skippedGroups, vehicleSimTrips, vehicleLiveExpenses, vehicleLive, vehicleGoLiveMonth
```

---

## Already done (do not redo)

- **Ledger key bug fixed.** Keys were built inline as `` `ledger-${name}` `` in 19
  places with inconsistent casing — `ledger.tsx` used the raw name, `history.tsx`
  used `.toLowerCase()`. Payments recorded in History were invisible in the Ledger,
  so customers appeared to still owe money they had paid. All 19 sites now route
  through `ledgerKey()` in **`src/core/storage/ledgerKey.ts`**.
- **`repairLedgerKeys()`** runs once at startup from `TMTBillingApp.tsx`. It finds
  ledgers already split across mis-cased keys, merges them (deduped by id), and
  deletes the stragglers. No-op once clean. Leave it in until the SQLite migration
  lands.
- **Second data-loss bug fixed.** Renaming `"raju"` → `"Raju"` normalizes to the
  same key, so the old code wrote the ledger and then immediately deleted it. Same
  flaw in the merge flow. Both guarded — see `history.tsx` ~line 1229 and ~1422.
- **OpenAI key removed** from `claude.tsx`. It was a live `sk-proj-...` key shipping
  inside the APK. ⚠️ **It is still in git history and may still be valid — confirm
  with the user that it has been revoked.** The AI follow-up feature now returns a
  fallback string; it needs a backend proxy before it can work again.
- **Dead code archived** to `.archive/`: `rajhome.tsx` (an 851-line diverged copy of
  `home.tsx`, imported nowhere), plus the empty `test.tsx` and `customername.tsx`.
- **Duplicate `PaperProvider`** removed from `App.tsx` (`TMTBillingApp.tsx` already
  mounts one).
- Every touched file re-verified as parsing clean.

- **Step 1 — design system landed.** `src/design/` holds the tokens (`tokens/colors.ts`,
  `spacing.ts`, `typography.ts`), `theme.ts` (app theme + Paper MD3 theme + React
  Navigation theme), and 16 components exported from `src/design/index.ts`: `Screen`,
  `AppBar`, `Card`, `Button`, `AppText`, `MoneyText`, `TextField`, `NumberPad`,
  `AmountSheet`, `SegmentedControl`, `StatTile`, `ListRow`, `Avatar`, `Badge`,
  `EmptyState`, `ConfirmSheet`, plus `Divider`/`Spacer`/`SectionHeader`/`KeyValueRow`.
  Screens import only from `../../design` — no hex colours, font sizes, or raw
  paddings in feature code.
- **`src/core/models/money.ts` landed early** (it was step 2's, but `MoneyText`
  needed it): branded `Paise` integers, `parseMoney`/`formatMoney` with Indian
  digit grouping, `ceilToRupee` for the existing round-up-to-the-rupee billing.
  14 unit tests in `src/core/models/__tests__/money.test.ts`.
- **`npm run typecheck`** → `tsc -p tsconfig.src.json`. Checks `src/` only; the
  legacy root `.tsx` files are untyped and would bury the signal. `src/` is clean.
- **The tablet is used in PORTRAIT: 800dp × 1280dp** (2560×1600 px at 320dpi; the
  device's natural orientation is landscape, so portrait is `user_rotation 1`).
  Design and check every screen at 800dp wide.
- **Content is capped to a centred column** (`layout.maxContent` = 720dp, applied by
  `Screen`; `wide` → 1040dp for reports/tables). 720 fills the portrait width with a
  small gutter and still protects the landscape case, where unconstrained the primary
  button became a ~1200dp bar and a field's label and value sat half a screen apart.
- **Temporary:** the design gallery `src/design/Showcase.tsx` is mounted in the tab
  bar as **Design**, in the slot the "Coming Soon" `purchase.tsx` stub occupied.
  `purchase.tsx` is still on disk. Restore or drop that tab in step 9.
- `SafeAreaProvider` now wraps the app root, and `PaperProvider`/`NavigationContainer`
  take the new themes.

### Step 2 — SQLite data layer ✅

Verified on the emulator against seeded legacy data: 4 legacy bills across 3
customers (two differently-cased "Raju Kumar" spellings folding into one, plus a
nameless bill and a mis-cased ledger key) imported as **3 customers, 4 bills,
5 items, 3 payments, 0 skipped**. A second launch logs "import already done" and
writes nothing. A wiped install starts clean.

- **`@op-engineering/op-sqlite` 17.1.3** installed. `npm install` in this repo needs
  `--legacy-peer-deps`: `react-native-print` pulls a `react-native-windows` peer that
  wants react 19.2.3 against this project's 19.1.0. Pre-existing, and irrelevant —
  `react-native-windows` is not installed and this app is Android-only.
- **After adding any native module, delete `android/app/build/generated/autolinking`
  before rebuilding.** Gradle caches `generateAutolinkingPackageList` as UP-TO-DATE
  and will happily install an APK whose `PackageList.java` omits the new module; the
  only symptom is a runtime "Base module not found" and `Cannot read property 'open'
  of undefined`.
- `src/core/db/` — `schema.ts` (DDL), `db.ts` (connection + migration runner),
  `index.ts` (`initDatabase()`, called once from `TMTBillingApp.tsx`).
- `src/core/repositories/` — `customerRepo`, `billRepo`, `paymentRepo`, `mappers.ts`.
  Balances and sales totals are SQL aggregates, not JS reductions over every bill.
- **The import is non-destructive.** `migrations/002_import_asyncstorage.ts` copies
  `savedBills` and every `ledger-*` key into SQLite inside one transaction and
  **never writes to or deletes AsyncStorage**. Guarded by `schema_migrations`, so it
  runs once. Do not delete the AsyncStorage originals until the user confirms the
  rebuilt screens are correct.
- **Legacy `type:'given'` means money RECEIVED from the customer** — `ledger.tsx:111`
  sums exactly those rows as "total paid". Importing it literally would invert every
  balance in the app. `parseLegacy.ts` maps it to `direction: 'received'`.
- Parsing is isolated in `migrations/parseLegacy.ts` with **no** AsyncStorage/SQLite
  import, so it is unit tested (17 tests) against the real legacy shapes. That is why
  `normalizeCustomerName` now lives in `core/models/customerName.ts`; `ledgerKey.ts`
  re-exports it so the 19 existing call sites are unchanged.
- **Only `grand_total` was ever stored**, as a string, and it is authoritative.
  `items_total` is recomputed from entries, `freight` is taken from the record, and
  the remainder is assigned to `labour_total` so that
  `items + labour + freight + old_balance = grand_total` holds for every row.
  Old balance was never stored separately and cannot be recovered — it is 0 on import.

### Step 3 — pricing extracted ✅

- `src/core/config/rates.ts` — `DEFAULT_RATES` (₹20/bhari labour, ₹17,100 EMI,
  ₹50/trip driver) plus the TMT / cement / hardware type lists and the invoice
  letterheads. Every pricing function takes `rates` as a parameter, so Settings can
  make them editable in step 9 without touching the formulas.
- `src/core/services/pricing.ts` — `lineAmount`, `validateLine`, `labourFor`,
  `billTotals`, `demoVehicleStats`, `liveVehicleStats`. All pure, all integer paise.
- **Behaviour preserved exactly**, because it is what the shop charges and quotes:
  - a line amount is rounded **up** to the whole rupee (`Math.ceil` in the original)
  - labour is per bhari, charged again for unloading, and applies **only to TMT bar
    lines** — cement and hardware never attracted it
  - the hardware `weight × quantity` fallback is not dimensionally meaningful but is
    what has been billed, so it is kept rather than "corrected"
  - the vehicle progress bar stays clamped to 0–100%; the surplus is what shows by
    how much a month beat the EMI
- **`__tests__/pricingParity.test.ts` re-implements the original float expressions
  from `home.tsx` verbatim** and asserts the new integer versions agree over ~500
  input combinations. If a pricing change is ever made deliberately, these fail on
  purpose — update them only alongside the decision to change what the shop charges.
- 67 tests across money, the legacy import, pricing and parity.

### Step 4 — Billing screen rebuilt ✅ (awaiting user review)

`src/features/billing/` — `BillingScreen.tsx`, `useBillDraft.ts`, `saveBill.ts`.
The **Billing** tab now serves this; `home.tsx` is no longer mounted but stays on
disk until the AsyncStorage readers are gone.

- **No arithmetic in the screen.** Every figure comes from `pricing.ts`.
- **The invoice template is now single.** `core/services/invoice/template.ts`
  replaces the 4 diverged copies. The two that survived differed only in page size
  and font size, so the content is written once and geometry is a variant:
  `'print'` (A4, 25mm left margin, 11px — the shop's small-format printer) and
  `'share'` (A5, 13px — readable in WhatsApp). Both outputs are unchanged.
  **Invoice money is plain `0.00` with no thousands separators** — that is what
  `.toFixed(2)` printed on every bill this shop has issued. Do not use
  `formatMoney()` there; its Indian grouping is for the screen only.
- **`saveBill.ts` writes BOTH SQLite and the legacy `savedBills` array.** History,
  Sales, Ledger and Vehicle still read AsyncStorage, so a SQLite-only write would
  look to the shop like the bill vanished. SQLite is the source of truth; the
  legacy mirror is best-effort and never fails the save. **Remove the legacy half
  once the last AsyncStorage reader is rebuilt (step 8), and only after the user
  confirms the new screens are correct.**
- Verified on device end to end: 10 bharis of 6 mm, 1250.5 kg @ ₹56.50 →
  **₹70,654** (the exact value `pricingParity.test.ts` predicts), labour ₹200,
  ₹400 with unloading, grand total **₹71,054**. Saved, then confirmed three ways:
  the "Bill saved" alert, the untouched legacy History screen rendering
  `₹71054.00 DUE`, and SQLite's own aggregate reporting `1 bill, ₹71,054
  outstanding`.
- `TMTBillingApp.tsx` logs `[db] sqlite holds N bill(s), ₹X outstanding` at
  startup. Temporary diagnostics — drop it once History and Reports show these
  numbers themselves.

### Step 5 — Customers + Ledger rebuilt ✅ (awaiting user review)

`src/features/customers/` — `CustomersScreen.tsx`, `LedgerScreen.tsx`.
New **Customers** tab; the `Ledger` stack route now serves the rebuilt screen.
`ledger.tsx` is no longer mounted but stays on disk.

- **The fuzzy matching is gone.** `normalized_name` is UNIQUE, so "Raju Kumar" and
  "raju kumar" cannot become two rows in the first place. That deletes the reason
  for history.tsx's Jaro-Winkler/Levenshtein scoring, its "find similar names"
  scan, the merge-suggestion dialog and the `skippedGroups` store. Merge survives
  as a deliberate action for genuinely different spellings ("Raju" vs "Raju
  Kumar") and is now two UPDATEs, not a rewrite of every bill.
- **Rename is one UPDATE.** Bills reference the customer by id, so the old
  "renaming raju → Raju deleted their ledger" class of bug cannot occur — there is
  no key to move.
- **`LedgerScreen` accepts `customerId` OR `customerName`**, because the legacy
  History screen still does `navigate('Ledger', { customerName })`. Drop the name
  branch once History is rebuilt.
- **Print statement renders real HTML** via `core/services/statement.ts`. The old
  screen "printed" by sending a react-native-view-shot screenshot of the scrolling
  view to the printer, so anything off-screen never reached the paper.
- **The reminder message is composed locally** (`followUpMessage`). The old one
  asked GPT through the API key that shipped in the APK; there is no key and no
  backend, so a Hinglish template replaces it. Same capability, no network.
- Verified on device: ₹71,054 due → recorded a ₹20,000 payment → **₹51,054** on the
  Ledger AND on the Customers list. That cross-screen agreement is exactly what the
  old `ledger-{name}` casing bug broke.

### Step 6 — History rebuilt ✅ (awaiting user review)

`src/features/history/` — `HistoryScreen.tsx`, `legacyMirror.ts`. The **History**
tab now serves this; `history.tsx` is unmounted but still on disk.

- **History is now bill-centric.** The old screen tried to be three things: a bill
  list, a customer-balance list, and the place you fixed duplicate names. Customers
  owns identity and balances, so this is the record of what was billed and when.
  The toolbar of coloured buttons went with it — "Find Similar Names", "Reset
  Skipped" and "Migrate Data" were maintenance for problems the schema no longer has.
- **`billRepo.listBills()`** joins the customer name and filters/searches in SQL.
  The old screen loaded the whole `savedBills` array into JS on every render.
- **The 1-second `setInterval` in `TMTBillingApp.tsx` is gone.** It re-parsed the
  entire bill array every second, forever, only to keep a count in the tab label.
  History shows its own totals from a SQL aggregate now.
- **`legacyMirror.ts` keeps `savedBills` in step** when a bill is archived or
  deleted, matching on `timestamp` (reliable both for bills the new screen saved
  and for imported ones). Without it, archiving would hide a bill from History
  while Sales carried on counting it. Delete with the rest of the legacy mirror in
  step 8.
- Verified on device: archive → bill hidden and Billed drops to ₹0 → "Show
  archived" reveals it with the badge → restore → back to ₹71,054.

### Step 7 — Reports rebuilt ✅ (awaiting user review)

`src/features/reports/ReportsScreen.tsx`. The **Reports** tab replaces **Sales**;
`sales.tsx` is unmounted but still on disk.

- **Billed vs received — the pair the old screen could not show.** `sales.tsx` only
  ever summed bill totals, so a month of big invoices looked identical whether or
  not anyone had paid. Reports shows Billed, Received, Average bill and Still out.
- **Everything is a SQL aggregate**: `salesByMode`, `salesByItemType`,
  `salesByPeriod` in `billRepo`, `receivedBetween` in `paymentRepo`. `salesByItemType`
  sums the LINE rows, which the old screen could not do at all — line items only
  existed inside a JSON blob on each bill, so it re-derived them in JS every render.
- **Line totals exclude labour and freight**, so "What sold" is deliberately less
  than "Billed". The screen says so in a caption rather than leaving the shop to
  wonder why two numbers disagree.
- **"Sariya", not "TMT", in the category breakdown** — the shop's own word for bar,
  carried over from `sales.tsx`'s category list.
- **`design/BarChart.tsx` draws bars with Views**, no chart library.
  `react-native-chart-kit` brings its own typography, colours and rounded-rect
  styling that no design token reaches; for a handful of bars and a baseline that
  is more constraint than help. It is hidden entirely when there is only one
  period, since a single bar shows nothing.
- Date windows match the old screen: 7 days / 30 days / 3 months / Year / All.
- Verified on device: line items ₹70,654 + labour ₹400 = **₹71,054 billed**,
  received ₹71,054, still out ₹0. The figures reconcile across the screen.

### Also added

- **"Archive paid"** in History, replacing the old "Delete Paid" button. Same rule:
  a bill counts as settled when its CUSTOMER owes nothing (active bills − payments
  ≤ 0), because payments are recorded against the account, not against an invoice.
  Archives every such bill and deletes its saved PDF to reclaim space, exactly as
  the old one did — safe because an invoice is regenerated from the stored bill
  rather than reopened from disk. `findFullyPaidBills()` does in one query what the
  old code did by looping every bill and re-reading every ledger key.

### Step 8 — Vehicle rebuilt, rates in Settings ✅ (awaiting user review)

`src/features/vehicle/VehicleScreen.tsx`, `src/features/settings/SettingsScreen.tsx`.
**Every screen is now rebuilt.** The tab bar is the six the audit targeted:
Billing · Customers · History · Reports · Vehicle · Settings.

- **Schema v3** adds `settings`, `vehicle_trips` and `vehicle_expenses`.
  `migrations/003_import_vehicle.ts` copies `vehicleSimTrips`,
  `vehicleLiveExpenses`, `vehicleLive` and `vehicleGoLiveMonth` across —
  non-destructive and guarded, same as 002. The legacy shapes are month-keyed maps
  with a day-of-month number, so the month key supplies the year.
- **Rates are rows now**, read through `settingsRepo`. ₹20/bhari, ₹17,100 EMI and
  ₹50/trip were literals in JSX and file-level consts; changing one meant shipping
  an APK. `pricing.ts` already took `rates` as a parameter, so nothing else moved.
- **Changing a rate does not touch saved bills.** A bill keeps the labour it was
  billed with — invoices must not change retrospectively. Settings says so on screen.
- **Live figures come from the bills table**, not a parallel copy:
  `own_vehicle = 1 AND status = 'active'`, mirroring the old screen's filter. So a
  bill archived in History stops counting towards the truck too.
- Verified on device: demo trip of ₹20,000 against the ₹17,100 EMI → surplus
  **₹2,900**, 100% (clamped), the exact figure `pricing.test.ts` predicts. Then EMI
  edited to ₹23,000 in Settings → Vehicle immediately showed **₹3,000 short, 87%
  covered**. Restored to defaults afterwards.
- The design gallery gave up its tab slot to Settings. `src/design/Showcase.tsx` is
  still on disk — re-add it as a `Tab.Screen` whenever the components need review.

**Still to do in step 9:** remove the AsyncStorage dual-write (`saveBill.ts` and
`features/history/legacyMirror.ts`) — nothing mounted reads `savedBills` any more,
but per the working agreement that only happens once the user confirms the rebuilt
screens are correct. Then the `MANAGE_EXTERNAL_STORAGE` permission fix, archiving
the dead legacy `.tsx` files, and the release build.

### Step 9 (partial) — storage permission fixed, legacy files archived

**No release build yet — the user wants to iterate on ideas first.**

- **All three storage permissions are gone from the manifest**, along with
  `requestLegacyExternalStorage`. MANAGE_EXTERNAL_STORAGE is restricted by Google
  to file managers, so declaring it would have got a billing app rejected outright.
- **None of it was ever needed.** `react-native-html-to-pdf` resolves its
  `directory` option against `getExternalFilesDir(null)` — the app's OWN external
  storage, no permission required. The permission was only reaching past that to
  copy a *second* copy into the public Downloads folder. Invoices now simply stay
  where they are generated (`Android/data/<pkg>/files/Bills`); printing reads the
  app's own file and sharing goes through react-native-share's FileProvider.
- **Trade-off:** the shop can no longer browse `Downloads/Bills` in a file manager.
  Bills are reached through History → Print / Share, which regenerates the PDF from
  the stored data. Settings gained **Clear saved PDFs**, since one file is written
  per print and there is no longer a file-manager view to tidy them from.
- **Fixed a startup race.** `repairLedgerKeys()` and `initDatabase()` were in two
  separate `useEffect`s, so they ran concurrently — the import could read a
  customer's `ledger-*` key while the repair was still merging and deleting its
  duplicates, double-counting or dropping payments. Silently, once, on the single
  launch that matters (first run on the shop's real data). Now chained: repair
  always completes first.
- **Legacy screens archived** to `.archive/*.tsx.bak`: `home`, `history`, `sales`,
  `ledger`, `vehicle`, `purchase`, `AIOrders`, `claude`. All were unmounted; only
  `App.tsx` and `TMTBillingApp.tsx` remain at the root. They are recoverable from
  `.archive/` and from git.

- **`react-native-fs` re-adds `WRITE_EXTERNAL_STORAGE` via manifest merging**, so
  the app manifest carries explicit `tools:node="remove"` entries for both storage
  permissions. Verified on the installed APK: requested permissions are now
  INTERNET, VIBRATE, RN's internal receiver permission, and SYSTEM_ALERT_WINDOW —
  and that last one comes from `react-native/ReactAndroid/src/debug/AndroidManifest.xml`,
  so it is debug-only and absent from a release build.
- **Fixed `.pdf.pdf`.** `invoiceFileName()` returned a name ending in `.pdf`, and
  react-native-html-to-pdf appends `.pdf` unconditionally
  (`new File(path, fileName + PDF_EXTENSION)`), so every saved invoice was called
  `Bill_Raju_Kumar_1785423897575.pdf.pdf`. The helper no longer includes the
  extension — pass filenames WITHOUT it.
- Verified on device: Print opens the Android print dialog and the PDF lands at
  `/sdcard/Android/data/com.billing/files/Bills/Bill_Raju_Kumar_<ts>.pdf`, with
  **no storage permission granted** and nothing written to public Downloads.

**Still open:**
- **The AsyncStorage dual-write is deliberately still in place** — `saveBill.ts`
  and `features/history/legacyMirror.ts`. Nothing mounted reads `savedBills` any
  more, so it *can* go, but it is the last safety net and removing it is the
  user's call once they are done iterating.
- **Share is still untested** — the emulator has no WhatsApp. Print reached the
  system dialog, but sharing goes through react-native-share's FileProvider and
  should be tried on the real tablet.
- Release build, signing, and the Play Store submission.

### Items 4, 6, 13 done — swipe actions and bill editing ✅

- **`design/SwipeRow.tsx`** wraps gesture-handler's `ReanimatedSwipeable`. Swipe
  right = edit, swipe left = delete. Used by History (bills), Billing (draft line
  items) and Vehicle (trips and running costs).
- **`react-native-reanimated/plugin` was missing from `babel.config.js`.**
  Reanimated has been a dependency all along but its Babel plugin was never
  configured, so the first worklet in the app failed with "Failed to create a
  worklet" / "Cannot read property 'makeMutable' of undefined". Added, and it MUST
  stay last in the plugins array. **Changing babel.config.js needs
  `react-native start --reset-cache`.**
- **Editing a saved bill now exists** (`billRepo.updateBill`). Before this an
  accidental bill could only be deleted and re-typed. The bill keeps its id, so
  payments and its place in History survive; items are replaced wholesale inside
  the transaction. History → swipe right, or the action sheet's "Edit", passes
  `editBillId` to the Billing tab, which loads the draft and switches to "Update
  bill". **Labour is not recomputed on edit** — a bill keeps what it was billed
  with, so a later rate change never rewrites a past invoice.
- **Removing a draft line item no longer asks for confirmation.** It is an unsaved
  line; a confirm cost a tap on every removal to guard against a rare mistake.
  Swipe removes it and `design/UndoBar.tsx` offers a 5-second undo instead.
  `ConfirmSheet` is now reserved for what undo cannot fix (deleting a saved bill,
  merging customers, wiping data).
- **Vehicle trips/costs were already deletable by tapping the row** — the shop
  asked for the feature anyway, which proved the affordance was invisible. They
  now swipe as well, with a visible hint line. Tapping still works.

**Testing note, not a product bug:** during this work 35 seeded bills turned up
archived and I could not account for it. Verified with two consecutive launches
and zero taps that the active count is stable (65 → 65), and the only writes to
`bills.status` are behind explicit confirm sheets. Cause was my own blind
`adb input tap/swipe` at fixed coordinates fired while the app was still
bundling — on History that region holds "Archive paid" and its confirm button.
**Wait for the screen to render before sending input.**

### Items 7, 8, 9 done — the billing flow ✅

- **#7 Freight and old balance are inline fields**, not sheets. They are two
  numbers on a bill; opening a full-screen keypad for each cost three taps where
  one would do. The big keypad is kept where it earns its place — `AmountSheet`
  still handles recording a payment against a balance.
- **#8 Printing asks "save this bill?" again.** That was the old `home.tsx` flow
  (print → "Save Bill?") and replacing it with a standalone Save button threw away
  the shop's muscle memory. Not offered when editing an already-saved bill.
- **#9 `design/ResultSheet.tsx` replaces the save `Alert`.** The old one rendered
  the app's most important number as body text in a grey OS dialog. The amount is
  now the largest thing on the sheet, with real buttons under it. Used for both
  the save result and the post-print question.

Verified on device: item ₹70,654 + ₹200 labour = **₹70,854**, saved through the
new sheet, then reopened via History → swipe right → "Edit bill" with every field
restored and the button reading "Update bill".

### Item 10 done — chart redesigned ✅

The chart now answers the question that was asked of it: **how the sales mix moves
over time**, not just a single total per period.

- **Stacked bars by category**, built from `billRepo.itemSalesByPeriod` (line-item
  rows grouped by period AND type, rolled up to the three categories in JS so the
  type→category mapping stays only in `config/rates.ts`).
- **`design/ChartLegend.tsx` replaced the separate "By category" section.** The
  chart and that list were the same three figures shown twice; the legend now
  carries swatch, share and amount together.
- **`categoryColors` in the design tokens** — indigo (Sariya), ochre (Cement),
  teal (Hardware). Colour follows the ENTITY, not its rank, so a category keeps
  its colour in every period and on every screen. Deliberately avoids green and
  red, which mean received and due everywhere else.
- **Bars are rounded at the data end only**, square on the baseline — rounding all
  four corners turned short bars into floating pills detached from the axis.
- **A category with sales never reads "0%"** — it shows `<1%`, because a rounded
  zero next to a ₹8,584 figure reads as a bug.
- Verified across ranges: 30 days is daily, 3 months weekly, All monthly, each
  with a visibly different mix.

**Never name a field `value` if it is read inside an inline `style={{…}}`.**
`BarSegment` originally had `value: Paise`, used as `flexGrow: segment.value`.
Reanimated's Babel plugin scans inline style objects for `.value` member access,
assumes it is a SharedValue read incorrectly, and warns — once per segment, per
bar, on every render of Reports. A false positive, but a real and very noisy one.
Renamed to `amount` (which is what everything holding money is called here), and
`LegendEntry` was renamed to match. Verified: **0 warnings** after opening Reports.

I first blamed this on gesture-handler's `ReanimatedSwipeable` internals. That was
wrong — the file and line pointed straight at our own `BarChart.tsx`.

### Item 2 done — Vehicle demo mode deleted ✅

Vehicle is now one thing: freight from bills marked "own vehicle", less driver pay
and running costs, against the EMI. Gone with it: the Go-live/Demo switch, the
hand-logged trips UI, `demoVehicleStats`, `listTrips`/`addTrip`/`deleteTrip`,
`demoMonthFigures`, and `getVehicleMode`/`setVehicleMode`.

- **`vehicle_trips` and its imported rows are KEPT.** Dropping a table destroys
  data the shop once entered; an unused table costs nothing. Only the code that
  read it was removed, so restoring the feature means restoring code, not data.
  The `vehicle.live` / `vehicle.goLiveMonth` settings rows are likewise left as
  vestigial rather than migrated away.
- The demo tests in `pricing.test.ts` were rewritten against `liveVehicleStats`
  with zero trips and zero expenses — the same arithmetic, so the EMI clamp and
  shortfall behaviour stay pinned. Still 67 tests.
- Verified on device, July: freight ₹7,300 (12 deliveries) − ₹600 driver −
  ₹6,136 costs = **₹564 net**, ₹16,536 short, 3% covered.

### Sound & vibration feedback ✅

`src/core/services/feedback.ts` plus an in-repo native module. Screens call
`feedback.billSaved()` — they say what HAPPENED and the service decides how it
feels, so the sound design lives in one place.

| Moment | Sound | Haptic |
|---|---|---|
| Bill saved | `save` — D5→A5 rising fifth | success (two beats) |
| Payment recorded | `payment` — E5→G5→C6 | success |
| Line item added | `tick` — 40 ms, quietest | light |
| Deleted / archived | `delete` — crumple + whoosh | heavy |
| Undo, bill restored | `undo` — A5→D5 falling | medium |
| Backup written | reuses `payment` | success |
| Own / Hired vehicle | `tempo` — two-tone truck horn | light |
| Unloading charged / not | `labour` — muted thud | light |
| Print | `print` — stepper chatter + motor | medium |
| Share to WhatsApp | `share` — rising "sent" whoosh | medium |
| Chart range changed | `chart` — three rising pips | light |
| Validation refused | **none** | error (three beats) |

- **The macOS trash sound is NOT shipped** — it is Apple's copyrighted asset and
  bundling it in a distributed APK is an infringement risk. `tools/make_sounds.py`
  synthesises a sound with the same *character* instead: ~90 scattered
  exponential-decay noise grains band-passed to 900 Hz–7 kHz (the papery crumple)
  over a whoosh whose low-pass cutoff sweeps 4 kHz → 350 Hz (the "into the bin"
  fall). Re-run the script to retune it; the seed is fixed so output is
  byte-identical and does not churn the diff.
- **The two toggles play ONE asset at TWO pitches**, via SoundPool's `rate`
  parameter (`OFF_PITCH = 0.84`). Both states sound, because on a two-state
  control silence for one state reads as a missed tap rather than as an answer;
  the falling pitch is the near-universal read for "switched off" and needs no
  teaching. One asset per toggle instead of two also means there is no second
  file to keep in step.
- **Only the toggles that change what the CUSTOMER IS CHARGED get a sound.** The
  mode and letterhead pills beside them do not — they change what is offered, not
  what is owed.
- **WhatsApp's own sound is NOT shipped** either, for the same reason as the macOS
  one. `share` is a rising whoosh — the exact inverse of `delete`, whose filter
  cutoff falls — so one reads as going away and out, the other as going away and
  down.
- **`printed()` and `shared()` fire BEFORE their await, not after.** `RNPrint.print()`
  resolves when the print dialog CLOSES, so confirming on resolution put the sound
  after the job was over — and never at all if the dialog was left open. Verified:
  the sound originally arrived only when the dialog was dismissed. The moment worth
  marking is the handoff. Android also cannot tell us whether a share actually
  reached WhatsApp, so the sound claims only what is true — the bill has been handed
  over.
- **🐞 Pre-existing bug fixed alongside: cancelling a share showed a false error.**
  `shareFile` (backups) passed `failOnCancel: false`, but `shareInvoice` and
  `shareText` did not — so react-native-share rejected with "User did not share"
  whenever the sheet was dismissed, and the screen reported "Could not share" for
  something the shop did on purpose. Both now match `shareFile`.
- **No new npm dependencies.** `android/.../FeedbackModule.kt` wraps SoundPool and
  Vibrator directly — ~100 lines for what an audio package would do less well.
  SoundPool decodes once at startup and keeps PCM in memory, so playback starts in
  single-digit ms; a confirmation that arrives 200 ms late stops reading as a
  response to the tap. Registered by hand in `MainApplication.kt` — app-local
  modules are not autolinked, since autolinking only scans `node_modules`.
- **`USAGE_ASSISTANCE_SONIFICATION`** is the AudioAttributes usage Android reserves
  for UI feedback, so silencing the tablet silences the app. A media usage would
  ignore that.
- **Look the module up through `TurboModuleRegistry.get()` first.** This app runs
  bridgeless (`newArchEnabled=true`), where `NativeModules` is a compatibility shim
  that does not reliably resolve a module registered by a legacy `ReactPackage`.
  `NativeModules` remains as the old-architecture fallback. The service also warns
  once at startup if the module is missing — otherwise every sound is a silent
  no-op indistinguishable from "the user turned it off".
- **Two switches, not one** (Settings → Sound & vibration, `design/ToggleRow.tsx`).
  They fail in different rooms: a busy shop drowns the sound but never the buzz; a
  quiet shop with a customer at the counter wants the buzz but not the chime.
  Stored via `settingsRepo`, cached in module state because they are read on every
  action — an awaited SQLite round-trip before a 40 ms click defeats the click.
- **Each switch demonstrates only its own channel.** Firing both made turning
  vibration on also play a sound, which made the switches look wired together.
- **Errors get vibration but no sound.** An error tone at a counter is heard by the
  customer too, and announces a mistake that is nobody's business but the
  shopkeeper's. The buzz reaches only the hand holding the tablet.

**Verifying audio on the emulator:** logcat is the wrong probe — SoundPool does not
log, and the emulator has no vibrator hardware, so both channels look dead either
way. Use `adb shell dumpsys audio` and look for
`player piid:N event:started` against the app's uid. That is what actually proves a
sound played. I twice concluded "it is not firing" from an empty logcat grep when
it was firing fine.

**Also: verify the screen before trusting a tap.** A Settings-tab tap that silently
failed left a later round of toggle taps landing on the Billing screen's mode
chips, and the resulting "no sound" readings meant nothing. Screenshot or dump the
UI to confirm where you are first — this is the same lesson as the earlier
fixed-coordinate `adb input` incident.

### Item 1 done — Customers and History merged into "Accounts" ✅

The user chose "merge into one tab with a toggle" from four options. Six tabs was
the real cost, not duplication.

- `src/features/accounts/AccountsScreen.tsx` owns the chrome — `Screen`, `AppBar`
  and the Customers/Bills `SegmentedControl` — so switching halves swaps only the
  list, not the frame.
- `CustomersScreen.tsx` and `HistoryScreen.tsx` now export **`CustomersView`** and
  **`BillsView`**: fragments with their own toolbars, lists and sheets, but no
  `Screen` or `AppBar` of their own. They stay in their own feature folders.
- **They were kept as two views, not collapsed into one list.** Customers sorts by
  who owes most and leads to a ledger; Bills is chronological and leads to
  reprint/edit/archive. Different questions, different sorts, different toolbars.
- Only the active half is mounted, so the other holds no `FlatList` and runs no
  query. Each loads on mount, which is what makes switching show fresh figures.
- Tab bar is now five: **Billing · Accounts · Reports · Vehicle · Settings**.

**The whole review backlog is done:** 1 ✅ · 2 ✅ · 3 ✅ · 4 ✅ · 5 explained
(not a bug) · 6 ✅ · 7 ✅ · 8 ✅ · 9 ✅ · 10 ✅ · 11 ✅ · 12 not reproducible ·
13 ✅.

### Delivery location + Own/Hired deliveries in Vehicle ✅

`bills.location` (schema **v4**), a Location field on the Billing page, and a
per-run delivery list on Vehicle split Own / Hired.

- **Schema v4 needed a real ALTER.** `CREATE TABLE IF NOT EXISTS` does nothing to
  a table that already exists, so a new column on `bills` would silently never
  appear on the shop's tablet. `db.ts` now carries `ADDED_COLUMNS` and applies
  each one only when `PRAGMA table_info` says it is genuinely absent — checked
  against the file's actual shape rather than against a recorded migration
  number, so it is correct after a restored backup too. ALTER ADD COLUMN is
  additive; existing rows get NULL and nothing is rewritten.
- **`location` is nullable and optional, forever.** Every bill written before v4
  has none, and most counter sales are carried away by the customer — forcing a
  location would add a field to every bill to serve the minority that are
  delivered. `locationLabel()` renders the absence as "No location" rather than
  a blank line, which reads as a rendering fault.
- **Blank normalises to NULL** (`normaliseLocation` in billRepo), so the list
  never has to know about two kinds of "no location".
- **A run is listed only when the bill charged freight** — the user's rule. A
  bill can be own-vehicle with ₹0 freight: the goods went on the truck but
  nothing was charged to carry them, and a row reading ₹0 buries the runs that
  earned money. The SQL clause is `freight > 0`; `hasFreight()` in
  `features/vehicle/deliveries.ts` is the same rule in TypeScript, and the tests
  pin it. **Change both together** — the repo carries a note saying so.
- **💰 The driver is paid only for own-vehicle runs that charged bhada.** The
  user's decision, made after seeing the trip count sit above the number of
  deliveries the screen could show. `liveMonthFigures` now carries the same
  `freight > 0` clause, so a run with no bhada on the bill no longer draws the
  per-trip rate. **This changes what the driver is owed** — it is a business
  rule, not a display tweak, and the trip count and the delivery list now agree.
  Verified on device: driver pay went from `3 × ₹50` to `2 × ₹50`, and the
  Freight tile's "3 deliveries" became "2", matching the two rows listed.
- **The Own / Hired control is a FILTER on the list, not a mode for the screen.**
  It started as a full-width `SegmentedControl` at the top, which made it look
  like it governed the EMI figures too. It now sits below Running costs as two
  small pills matching the month chips, because that is what it acts on. The EMI
  half of the screen is always the owned truck — a hired tempo has no instalment.
- **The chart is a THIRD state of the same switcher, not something stacked above
  the list.** Own · Hired · Chart: picking Chart replaces the history list. They
  answer the same question at two zoom levels — "which runs happened" and "how
  has the mix moved" — and showing both at once made the section too long for
  either to be readable. The 3M/6M/12M range pills appear only in the chart
  state, because a control that does nothing in two of three states is worse than
  one that comes and goes with its subject. **6M is the default** — three months
  is too few to show a trend, twelve squeezes the own/hired bar pair too thin on
  an 800dp tablet.
- **Two more sounds**: the `tempo` horn on the fleet pills (the same asset and
  pitch pair as the Billing page's Own/Hired toggle, so the control sounds the
  same wherever it appears), and a new `chart` sound — three rising pips — on the
  range pills. The chart one is quieter and lighter, because it changes what you
  are LOOKING at, not what anyone is charged.
- **`monthsWithData` now includes any month with freight**, not just own-vehicle
  months. Otherwise the Hired tab had no month chip to sit in during a month when
  every run went out on a hired tempo.
- **Backup needed no change** — it is `SELECT *` with columns derived from the
  row keys, so `location` round-trips automatically. An old backup restored into
  the new app simply leaves the column NULL.
- **`design/FleetChart.tsx` — one chart, four series** (the user supplied a
  reference image). Grouped BARS for trips on the left axis, LINES for the money
  those trips made on the right. The pairing is the point: a month can be mostly
  own-vehicle by trip count while most of the money came from two large hired
  loads, and no single-series chart shows that. A test pins exactly that case.
- **⚠️ It has TWO AXES, which this app otherwise refuses.** A second axis lets
  you put the crossover anywhere by rescaling, so bars and lines here must not be
  read against each other — only each series against its own axis. Built because
  the shop asked for this picture, and made as honest as possible: both axes
  start at zero, and each is tinted to the series it measures.
- **Drawn with `react-native-svg`, not Views.** Bars alone can be Views (see
  `BarChart`), but a line series needs real polylines, and one shared coordinate
  system is what keeps bars and lines aligned.
- **🐞 Axis labels were uneven on the first build** — the trips axis read
  `5, 4, 3, 1, 0`. Picking a round max and then slicing it into N parts gives
  fractional steps that collapse when rounded. `niceAxisMax` chooses the STEP
  first and multiplies back up, so every label is distinct and evenly spaced, at
  the cost of a little headroom. `minStep` keeps trips on whole numbers.
- **`fleetColors` in the tokens** — indigo (own) and ochre (hired). Each fleet
  appears twice, as a bar and as a line, so the legend swatch shows the MARK as
  well as the colour.
- **`BarChart` and `ChartLegend` take a `formatValue`** and a plain `number`
  rather than `Paise`. They were money-only by accident, not by nature. `Paise`
  is assignable to `number`, so Reports is unchanged.
- **25 tests** in `features/vehicle/__tests__/deliveries.test.ts` covering the
  zero-freight rule, the summary agreeing with the visible rows, integer-paise
  totals, the null/blank location fallbacks, trips and money being allowed to
  disagree about which fleet is bigger, shares being of TRIPS not money, and
  shares returning 0 rather than NaN on an empty month. **93 tests total.**
- **`monthsWithData` includes any month with freight**, not just own-vehicle
  months, or the Hired filter had no month chip to sit in during a month when
  every run went out on a hired tempo.
- Verified on device: a bill saved with freight ₹1,200 and location
  "Chandrakona" appears under Own as `Sk · Chandrakona · 11/08 · ₹1,200`; older
  seeded bills show "No location"; switching to Hired swaps the list to
  `Meena Traders · ₹513` and its caption, leaving the EMI figures alone.

### Navigation rebuilt — raised action button ✅

The user supplied a reference and said ours "is flat". Five slots, the middle one
lifted out of the bar: **Dashboard · Bills · ⊕ New Bill · Customers · More**.

- **`design/TabBar.tsx`** is a custom `tabBar` for the navigator. The default one
  puts five equal items in a strip, which makes "write a bill" — the thing the
  app is FOR, done fifty times a day — exactly as prominent as Settings.
- **The raised button is INK, not the accent.** It is an action, and every
  primary button in this app is ink (Save bill, Back up my data) while the accent
  is reserved for things you read. The reference used one colour for both;
  keeping our own split is what stops the app looking like two designs stitched
  together. One line to change if the shop wants it indigo.
- **🐞 The bar needs top padding equal to half the circle.** Without it the
  navigator measures only the bar, the raised button overhangs into the screen,
  and the last row of every list ends up half-covered. Caught on device — the
  first build had the FAB sitting on top of a "What sold" row.
- **The Accounts tab was split back into Bills and Customers.** It was merged to
  get from six tabs to five; the raised button plus a More tab does that better,
  and answering "who owes what" no longer costs a toggle tap on the way in.
  `CustomersView` / `BillsView` were already fragments, so the split was two new
  wrapper screens (`features/bills/BillsScreen`, `features/customers/CustomersTabScreen`)
  and nothing moved. `features/accounts/` is deleted.
- **Vehicle and Settings are behind More — and there is NO More screen.** They are
  ordinary `Tab.Screen`s deliberately ABSENT from `TAB_CONFIG`, so `AppTabBar`
  skips them (`if (!config[route.name]) return null`). More is a `trailing`
  BUTTON on the bar, not a route: it toggles `moreMenu` and floats two pills over
  whatever is already showing. Picking one switches tab. So the content behind
  never goes blank, the bar never disappears, and nothing needs a back button.
  - Tried and rejected first: a stack route with back buttons (hid the bar), then
    a real More landing screen (a page whose only content was the two options).
  - **No dim.** Quick secondary navigation, not a modal — the figures behind stay
    readable while you choose. An earlier grey scrim is what the user called
    "cheaply built".
  - `features/more/moreMenu.ts` is a `useSyncExternalStore` module holding `open`
    and the MEASURED `barHeight`. The bar is the navigator's child and the menu is
    the navigator's sibling, so no context inside a screen can reach both; the
    height is measured because the pills float 12dp above a bar whose size depends
    on the safe-area inset.
  - The menu renders ABOVE `Stack.Navigator` and switches tab through
    `createNavigationContainerRef` — inside a screen it would be clipped to the
    area above the bar.
  - **Frosted glass, no blur library.** `glass` in the colour tokens: translucent
    warm-white fill, a bright hairline along the TOP edge, and a shadow. Real
    blur needs a native module and Android's shimmers while a list scrolls
    behind it; the layering carries the effect anyway. The user chose this over
    adding `@react-native-community/blur`.
  - **The bar is `position: absolute`**, out of the navigator's flex column, so
    content passes UNDER the glass — otherwise translucency reveals only flat
    canvas and is pointless. Screens leave their own room via
    **`useTabBarSpace()`** (`design/tabBarSpace.ts`): the HEIGHT comes from the
    bar measuring itself into a module store, and WHETHER THERE IS ONE from
    `BottomTabBarHeightContext` being defined — Ledger is a stack screen pushed
    over the tabs and must not leave a 100dp gap above its footer. `Screen`
    applies it to scroll content and to the pinned footer (a Save button hidden
    behind the bar would be the worst thing to lose); the three list screens
    apply it to their own `contentContainerStyle`.
  - **🐞 No `overflow: 'hidden'` on the bar.** The raised FAB is its child and
    hangs above it, so clipping cut the circle in half. Caught on device. The
    top highlight insets its own ends instead of being clipped to the radius.
  - `MorphIcon` in `TabBar.tsx` cross-fades ••• → × through a 90° turn. The two
    glyphs share no strokes so nothing can truly morph; the rotation is what makes
    it read as one button changing state rather than being swapped.
- **Reports is titled "Dashboard"** to match its tab. Tapping a tab and landing
  on a differently-named screen is small friction, but it is friction.

### Launch screen ✅ (not yet built/verified on device)

`src/features/launch/LaunchScreen.tsx` — three ribbed TMT rods rise with a stagger,
a cement sack drops onto them, the wordmark fades up. It covers real work: the
database opening, migrations, and on a first launch after upgrading, the entire
AsyncStorage import.

- **Everything is DRAWN with `react-native-svg`, not downloaded.** The APK is handed
  to the shop over WhatsApp — that is distribution, and a stock photograph of rebar
  carries the same licensing risk as the copyrighted sounds already refused (see
  `tools/make_sounds.py`). A raster also could not animate at the joints; the rods
  rise independently and the sack lands on top of them.
- **Each piece is its own small `<Svg>` inside an `Animated.View`**, not one `<Svg>`
  with animated `<G>`s. `react-native-svg` does not accept `style` on a `G` (TS2322),
  and animating SVG props at all rules out the native driver — which would put this
  animation on the JS thread during the one moment that thread is busiest.
- **`splash` and `booted` are two separate flags.** The work finishing does not take
  the screen down; the screen decides, so a fast start does not flash it away
  mid-movement. `booted` is set in `.finally()`, not on success — a failed migration
  must not strand the shop on an animation.
- **Rods are STEEL, not indigo** (`materials` in the colour tokens). TMT bar is
  blackish grey; an indigo rod read as a chart. Each material carries three
  values — body, lit edge, shadow — because that is what stops a rectangle
  reading as flat. The sack falls in from off the top of the screen and throws
  up a puff of dust where it lands.

**Starting up is THREE screens, and all three must agree.** This is the part
that took two rounds to get right:

| Stage | Drawn by | Ends when |
|---|---|---|
| 1. Platform splash | Android (12+ only) | the activity draws |
| 2. Window background | `windowBackground` | React paints its first frame |
| 3. `LaunchScreen.tsx` | us | the work is done AND the entrance has played |

- **🐞 Stage 2 was blank for 2–3 seconds** — the shop's words were "blank screen
  between the logo and the launch". It was a bare colour, so the logo vanished
  the instant the platform splash ended and nothing replaced it until the bundle
  had loaded. `drawable/launch_window.xml` is now a layer-list: the canvas
  colour with **the same logo, at the same 240dp box the platform uses**, so the
  icon simply stays put across the handover and nothing blinks. On a debug build
  stage 2 is the wait for Metro; on release it is a few hundred ms.
- **Do not try to delete the Android 12+ logo.** An earlier attempt pointed
  `windowSplashScreenAnimatedIcon` at a transparent drawable. It is possible,
  but it made the gap *more* obvious, and the shop's actual ask was for the logo
  to sit LONGER. Keeping it and carrying it into stage 2 is what closed the gap.
- **Keep `splash_background` in step with `palette.background` by hand.** There
  is no way to share a token across JS and Android resources.
- **🐞 The animation was too fast to see.** `MIN_VISIBLE` was 1,500ms against a
  ~1,100ms entrance. It is now derived: `ENTRANCE + 700`, with the rod and sack
  durations named at the top of the file. **`MIN_VISIBLE` must stay longer than
  the entrance** or the fade starts while the sack is still falling.

### Motion ✅ — `src/design/motion.ts`

One place owns durations, easings and the reduce-motion check, and screens never
write an `Animated.timing` of their own. Three rules the whole app follows:

1. **Every animation is ONE-SHOT.** Nothing loops, pulses forever, or spins while
   you wait. This tablet sits on a counter all day; a thing that keeps moving in
   the corner of the eye is an irritation by the second week, and it keeps a
   native driver awake for nothing.
2. **Transform and opacity only**, so everything is native-driven. Animating a
   height or a colour hands the work back to the JS thread — which on this app is
   also the thread running SQL.
3. **Motion must MEAN something**: either where a thing came from, or what
   changed. Decoration that says neither gets removed however nice it looks.

Everything honours the OS "remove animations" setting through `useReduceMotion()`,
and every component jumps to the FINISHED state rather than skipping its render.

| Primitive | What it is for |
|---|---|
| `Appear` | One-shot entrance: fade + a few dp of travel, or a scale settle |
| `staggerDelay(i)` | List waves, capped at `MAX_STAGGER_INDEX` (8) |
| `<Section appearIndex={n}>` | The same entrance, declared as a position in the screen's wave |
| `useCountUp` | A figure counting to its value — `<MoneyText animate>` |
| `usePulse` | A single bump when a figure changes — `<MoneyText pulse>` |
| `usePressScale` | The squash under a finger. Every `Button`, and the raised FAB |
| `ProgressBar` | Fills with `scaleX`, never an animated width |

Where they are used, and why each one earns it:

- **Dashboard tiles count up.** Changing the period is the main thing the shop
  does there, and the tick is what says which figures moved and by how much.
- **Bill total PULSES, it does not count.** It recalculates on every keystroke of
  a weight or a rate, so a count-up would always be chasing the last one and read
  as lag. This is the rule: **count for figures that settle, pulse for figures
  the shop is typing into.**
- **Chart bars grow from the baseline** (`transformOrigin: 'bottom'`), and regrow
  when the range changes — otherwise the only sign a range tap did anything is
  that the shape is now different.
- **List rows arrive in a wave, but only the first screenful** (`Appear`'s
  `enabled`). A row that animates when it is recycled mid-scroll arrives blank
  BEHIND the finger, which reads as the list failing to keep up.
- **Tab icons hop once when focused.** The colour says which tab; the hop says the
  tap LANDED, which matters on a tablet where a screen takes a moment to draw.
- **The save sheet's tick springs in and throws a ring**, and the amount counts up
  from zero. That sheet is the app's best moment.
- **Whole sections arrive in reading order** on Dashboard, Vehicle and Settings —
  `appearIndex` rather than an `<Appear>` wrapper at each call site, so a screen
  still reads as a list of sections and their order rather than as a list of
  animations. The margin stays on the section's own view, so layout is unchanged
  and `appearIndex` can be added or removed without touching spacing.

**⚠️ `useCountUp` is the only animation that cannot use the native driver** — it
changes text, so every frame is a React render. It is kept cheap by rounding to
whole rupees in flight (state only changes when a visible digit does), and it is
opt-in and reserved for hero figures. **Never put it on a list row.**

### Profiling, on the emulator ✅

Measured on a release build (`-PemulatorAbi=1`), seeded with 43 bills.

**🐞 `migrate()` was 788ms of a 793ms database init — and did no work at all.**
The 19 `CREATE TABLE IF NOT EXISTS` statements are no-ops on an existing
database, but each ran through `await db.execute`, and each of those is a full
async round trip to the native thread and back: ~35ms apiece on this emulator.
The proof it was the round trips and not the SQL is that the two imports, which
run real queries, took 4ms and 1ms in the same launch. They are `executeSync`
now — which is what `getDb()` already used for its PRAGMAs.

| | Before | After |
|---|---|---|
| `migrate()` | 788ms | **0–1ms** |
| Database init | 793ms | 40–67ms |
| **JS boot total** | 686–1982ms | **128–182ms** |

**Blocking the JS thread is correct HERE and nowhere else.** It happens once,
before the first screen exists, behind an animation that is native-driven and
cannot be stalled by it. `db.ts` carries a warning not to copy the pattern into
screen code.

Everything else came back healthy: cold start to first frame 938–1560ms,
prefetch (8 queries) 9ms, 168MB PSS. The `[db] init` and `[boot]` lines are
permanent — no profiler is ever going to be attached to the shop's tablet, so
the app has to be able to say which phase was slow.

**⚠️ Frame stats from this emulator are worthless — do not act on them.** The
Bills list measured 91% janky, 73ms median. The stock Android **Settings app on
the same emulator** measured 88.6% janky with a WORSE tail (113ms vs our 89ms at
p90), and `gfxinfo` reported GPU percentiles of `4950ms`, which is nonsense.
Those numbers describe the emulator, not the app. Scroll smoothness can only be
judged on the real tablet — do not "fix" jank measured here.

**Boot TOTALS are noisy here too — only `migrate` is a stable reading.** Five
launches of the same build, minutes apart, gave boot totals of 668 / 1258 / 1448 /
2029 / 2117ms, and the cost moved between phases that do no work: ledger repair
998ms then 17ms, vehicle import 422ms then 8ms, when both are a single `SELECT 1`
guard on an already-completed migration. What IS stable across every launch is
`migrate 0–1ms`, which is the fix above holding. Treat a one-off slow phase here
as scheduling noise, not as a regression — a phase is only worth investigating if
it is slow CONSISTENTLY, and the shop's tablet is the only place the total means
anything.

### 🐞 Fixed: Dashboard and Customers disagreed about what the shop is owed

Found while walking the screens after the animation work. Dashboard →
Outstanding read **₹42,95,764**; Customers → Total due read **₹43,17,062**. Both
label the figure as money owed across every customer, and CLAUDE.md's own rule
is that cross-screen figures must reconcile.

The Customers header sums its already-loaded rows with
`Math.max(row.due, 0)` — clamped per customer. `totalOutstanding()` was a single
global `SUM(active bills) − SUM(payments)`, so a customer who has OVERPAID
reduced what everybody else appeared to owe. The ₹21,298 gap was exactly the
credit sitting on overpaid accounts.

**The clamped one is the truthful one, so that is now the only one.**
`customerRepo.totalDue()` does the per-customer clamp in SQL
(`SUM(MAX(due, 0))` over a per-customer subquery) and both callers —
`features/reports/reportData.ts` and the `[db]` startup line in
`TMTBillingApp.tsx` — use it. `totalOutstanding` is deleted, not aliased; a
second name for a money figure is how the two definitions drifted apart in the
first place.

**A credit balance is money the shop OWES BACK.** It is not a deduction from its
receivables, and it must never quietly cancel another customer's debt.

### Sales trend lost its headline figure ✅

The card led with the same ₹56,05,226 the Billed tile shows directly above it, so
the chart's own card repeated what the reader had just been told. Removed, and no
title put in its place — the section already carries a "Sales trend" overline like
every other section. A chart is about the SHAPE of sales over time, which a single
total says nothing about.

### Marking a bill paid from Bills ✅

Swipe right on a bill to settle it. The gesture has **two depths**, and they
make different promises:

| Gesture | What happens |
|---|---|
| Short swipe → tap **Paid** | Confirm sheet naming the exact figure, then records it |
| **Full swipe** (past half the row) | Records immediately · `kaching` · "Payment recorded in full — Undo" |

- **⚠️ A payment belongs to the CUSTOMER, not to an invoice.** There is no
  per-bill allocation in the schema and adding one would change what this app
  is — the shop takes ₹20,000 against an account, not against invoice #4. So
  "mark paid" records the bill's total **capped at what the customer still owes
  overall**. Without the cap, settling a part-paid bill would push the account
  into credit, and per the `totalDue` rule a credit is money the shop owes BACK.
  The confirm sheet says so on screen, and explains the cap when it applies.
- **The full swipe skips the confirmation; the UNDO is the safety.** A confirm
  on the commonest action in a busy shop costs a tap every time to guard against
  a rare mistake. `UndoBar` costs nothing until the mistake happens, and then
  fixes it completely — it deletes THAT payment by id, so nothing is left in the
  ledger. **Only wire `onLeftFullSwipe` to something reversible.** Never a delete.
- **`SwipeRow` decides full-vs-partial on RELEASE, not on crossing.** A
  `useAnimatedReaction` writes "past the commit point" into a ref (two `runOnJS`
  transitions, not per frame) and `onSwipeableWillOpen` reads it. So dragging past
  the threshold and pulling BACK before letting go still just opens the row —
  changing your mind mid-swipe has to work, or the gesture cannot be allowed to
  commit without asking.

**Three traps in `ReanimatedSwipeable`, all found on device — the first build of
this gesture was unreachable and silently did nothing:**

- **🐞 `overshootLeft={false}` makes a full swipe IMPOSSIBLE.** It pins the drag
  to the action's own width (88dp), so a threshold expressed as a fraction of the
  ROW can never be crossed. The row opened to the button and stopped, with no
  error anywhere. A row with `onLeftFullSwipe` must overshoot.
- **🐞 `friction` divides the drag.** At the app's default of 2 the row travels
  half as far as the hand, so "all the way to the right" moves it only halfway and
  the commit point needs a drag wider than the tablet. Full-swipe rows use
  `friction={1}` and follow the finger 1:1; every other row keeps 2.
- **🐞 `onSwipeableWillOpen` reports the DRAG direction, not the edge.** The
  left-hand action is revealed by swiping RIGHT, so `'right'` arrives — a guard
  reading `'left'` rejects every gesture. Same for `onSwipeableOpen`.
- The green pane is an **absolutely-positioned backdrop** behind the 88dp button,
  not a wider button: gesture-handler MEASURES the action row to decide where the
  row rests open, so widening the button would make a short swipe open the row to
  full width. The backdrop is outside that measurement, so colour follows the
  finger while the resting position stays a button.
- Past the commit point the label cross-fades **Paid → Release**, on the UI thread
  through two `useAnimatedStyle`s. A conditional render would re-render a list row
  mid-gesture. Both labels sit in a fixed 64dp slot — sized to the resting word,
  the wider armed one was clipped to "Rele".
- **The undo window is 10s here, not the default 5s.** Everywhere else undo backs
  up something the shop just confirmed on a sheet; this backs up a commit made by
  gesture alone, so it has to survive the shopkeeper looking up at the customer.
  The bar also names the FIGURE — it is the only sight of the amount on a path
  with no sheet.
- **Verified end to end on the emulator.** Baseline ₹42,30,792 → seven swipe
  payments totalling ₹10,51,244 → **₹31,79,548**, identical in `totalDue()` and on
  the Dashboard. The cap and the guard both fired in sequence on one customer:
  the first full swipe took the bill's ₹4,61,759, a second took only the ₹1,13,256
  still owed elsewhere, and a third refused with "Already settled". Undo deleted
  its payment and the figure returned exactly.
- **Screenshots are the wrong probe for the undo bar.** `screencap` costs ~1–1.5s,
  so it lands either before React commits or after a short window closes; three
  runs in a row "proved" the bar was never rendering while it was rendering fine.
  `adb shell uiautomator dump` is immediate and gives the text and bounds — use it
  for anything transient. Same lesson as `dumpsys audio` for sound.
- **Bills now shows a green `Paid` badge** on rows whose customer owes nothing —
  the same rule "Archive paid" uses. Without it the swipe left the row looking
  identical and the shop had no way to see anything had happened. It is a
  per-CUSTOMER fact shown on a bill row, which is the honest reading: the
  account is clear.
- **The AMOUNT is coloured to match** (the user asked for it): green settled,
  red owing, exactly as Customers colours a balance — so the colour means the
  same thing on both screens and the state is readable from the figure alone,
  not just from a small badge. Same per-customer rule as the badge; there is no
  per-invoice allocation to colour by. **An archived bill is MUTED**, not red or
  green: it has stopped counting towards totals, so claiming it as either would
  be a lie. Verified on device across all three states.
- **`kaching` is the only sound louder than `payment`**, and it fires only on
  the full swipe. It is not decoration there — it is the confirmation, because
  no sheet appears.

#### 🐞 Fixed: swiping two bills quickly only paid the first

The shop's report, and it was three separate faults stacked on one gesture.

- **🐞 The killer: a re-render CANCELS a swipe already under way.** Every
  callback handed to `ReanimatedSwipeable` must keep the same identity for the
  life of the row. Inside gesture-handler the chain is
  `onSwipeableWillOpen`/`renderLeftActions` → `dispatchImmediateEvents` →
  `animateRow` → `handleRelease` → **`panGesture` (a `useMemo`)**, so a changed
  identity hands `GestureDetector` a NEW gesture mid-drag and the old one's
  `onEnd` never arrives. Settling one bill reloads the list, every row
  re-renders with fresh closures from `renderItem`, and the swipe in progress on
  the next row silently does nothing — no error, no log, no visible failure.
  `SwipeRow` now mirrors its props into a ref and builds every callback with an
  empty dependency list. **Verified on device: before the fix a second swipe
  750 ms after the first wrote nothing; after it, both.**
- **⚠️ Payments are now written STRICTLY ONE AT A TIME** (`payQueue`, a promise
  chain in `BillsView`). This is correctness, not tidiness: each payment is
  capped at what the customer still owes, that cap is READ from the database,
  and two overlapping swipes on the same customer both read the balance from
  before either payment. Two ₹5,000 bills against a ₹6,000 balance would have
  recorded ₹10,000 and pushed the account ₹4,000 into credit — which per the
  `totalDue` rule is money the shop owes BACK.
- **Only the NEWEST reload may write its results** (`loadSeq`). Two loads in
  flight can finish in either order, and the older one landing last put a
  pre-payment `settled` set on screen — a row that stayed red although the money
  was recorded.
- **The undo bar ACCUMULATES a burst.** It used to be one payment id, so each
  new bar quietly replaced the previous offer while the earlier payments stayed
  written. It now holds a list — "3 payments recorded · ₹2,92,914" — and undo
  deletes every one of them. `UndoBar` gained `resetKey` so each addition
  restarts the countdown; otherwise the last thing the shop did is the one they
  have least time to take back.
- Verified on device: two rapid swipes on Ramesh Yadav wrote ₹40,256 then
  **₹1,41,671 — the capped remainder, not the bill's ₹2,22,183** — leaving due
  exactly ₹0 and both rows green. Three rapid swipes on Anil Sharma showed
  "3 payments recorded · ₹2,92,914" and one Undo tap removed all three.
- **The undo bar cannot be tested across two tool calls.** The window is 10 s and
  the gap between commands is longer than that; the tap has to be in the SAME
  `adb shell` line as the swipes (`input swipe …; sleep 2; input tap …`). One
  round of "undo does not work" was entirely this.
- **`kaching` is the ONE sound that is not synthesised.** The user supplied
  `kaching.mp3` and asked for it, so `res/raw/kaching.mp3` replaced the
  generated `kaching.wav`. It is therefore the only asset in the APK whose
  licensing this repo cannot vouch for — every other sound was rebuilt from
  scratch precisely because the APK is distributed over WhatsApp. Flagged to the
  user; their call. **Before a Play Store release, confirm where it came from.**
  - `make_kaching()` is still in `tools/make_sounds.py` but is deliberately OUT
    of its `SOUNDS` map — a `.wav` and an `.mp3` with the same stem in `res/raw`
    is a duplicate-resource build error, so regenerating it would break the
    build until the mp3 is deleted. That is also the route back: delete the mp3,
    put the entry back.
  - The synthesised one's inharmonic partials (1 · 1.19 · 1.5 · 2 · 2.67 · 3.42)
    are what made it read as struck metal rather than a chime, if it is ever
    needed again.
  - **A `res/raw` change cannot arrive by Fast Refresh.** It is a native
    resource, so it needs `./gradlew.bat installDebug -PemulatorAbi=1` and a
    reinstall — reloading the bundle keeps playing the old asset.

#### 🐞 Fixed: swiping ONE bill turned all of that customer's bills green

The shop's words: *"swiping one Sunil Verma bill makes all Sunil Verma bills
paid, money figure in the bill and the undo bar is completely different,
something is seriously wrong, this could be catastrophic."*

**The money was never wrong.** Audited on device: 6 active bills ₹6,33,702,
payments ₹6,33,702, due ₹0 — correct to the paisa. The undo bar's ₹1,88,759 was
the CAP (what the account still owed), not the bill's own total. But a screen
that pays one bill, greens six, and names a third figure is indefensible however
right the arithmetic is, and it was reported as catastrophic because it looked
exactly like data loss.

Both symptoms were the same root cause: **paid-ness was a per-CUSTOMER fact
being drawn on a per-BILL row.** Offered the user three fixes; they chose to tag
payments to bills.

- **Schema v5 adds a NULLABLE `payments.bill_id`.** Applied through the existing
  `ADDED_COLUMNS` + `PRAGMA table_info` mechanism, so it is correct on a fresh
  install, an upgrade, and a restored backup alike.
- **⚠️ Money still belongs to the ACCOUNT. Nothing reads this column for money.**
  Every balance, total, Dashboard tile and Report is still `sum(active bills) −
  sum(ALL payments)`. `bill_id` is a DISPLAY fact — which bill the shop was
  pointing at — and adding allocation logic to it would change what this app is.
  NULL means "against the account generally": Ledger cash, and every payment
  written before v5. Those are unallocated on purpose, not by omission.
- **A bill reads as paid under EITHER of two rules** (`isPaid` in `BillsView`):
  1. tagged payments against that bill ≥ its grand total, **or**
  2. the customer's whole account is clear.
  **Rule 2 cannot be dropped.** Ledger payments are deliberately untagged, so a
  shop that settles an account with one ₹2,00,000 cash payment would otherwise
  see every one of its bills still red. Rule 1 is what stops one swipe greening
  six; rule 2 is what stops a cleared account looking unpaid.
- **The undo bar names the BILL's figure now**, because a full swipe records that
  bill's total. It still explains the cap when one applies — "Account cleared ·
  ₹1,88,759 of ₹2,22,183 — the rest was already paid" — so the two figures
  disagreeing is stated rather than left to be discovered.
- `paymentRepo.paidPerBill(billIds)` is one grouped query for the visible page.
- Verified on device: Anil Sharma, 7 bills, ₹5,35,485 owed. Full-swiped the
  ₹1,860 bill → **that row alone** green with a Paid badge, the other six still
  red, undo bar "Payment recorded in full · ₹1,860", and `payments.bill_id`
  holding that bill's id.

**Still open:** `LedgerScreen` lists payments and now has `billId` available but
does not show it. "Archive paid" / `findFullyPaidBills` remain purely
account-level, which is still the right rule for reclaiming PDF space.

#### The Bills list is Gmail-dense now

The user sent a Gmail inbox screenshot: *"make the name of the customer bold and
remove spaces between the bills, the date is already on the card."*

- `SectionList` → `FlatList`. **The day headings are gone** — every row already
  carries its own date, so the headers repeated it and cost a full band of
  height per day.
- Rows are no longer `Card`s. They sit flush with a hairline divider, which is
  what lets a tablet show a day's billing without scrolling.
- `ListRow` gained `titleBold` — the customer NAME is what the eye scans down a
  dense list, the same job Gmail gives a sender.
- **The divider belongs to the WRAPPER `View`, not to the row.** On the row it
  travels with the swipe and draws a grey line across the green Paid pane.

### 🐞 Fixed: archiving a bill erased it from the Dashboard and the truck

The shop's report: *"archiving paid bills removes them from dashboard data, that
should not happen, dashboards are meant for analytics."* Correct, and it was
worse than a display quirk — "Archive paid" is offered on every settled bill, so
using the app as intended quietly rewrote months of sales figures. On the
emulator 40 of 43 bills were archived and the Dashboard read **₹6,00,604**
instead of **₹56,05,226**.

**The rule now, and it is a split, not a global setting:**

| | Counts archived? | Why |
|---|---|---|
| **Analytics** — Dashboard, Reports, the charts, Vehicle | **Yes** | "What did this shop sell?" is history, and history does not change. A bill that was issued was issued. |
| **Balances** — Customers, Ledger, Outstanding, "Archive paid" | **No** | "What is owed right now?" — and archiving is exactly how the shop takes a bill out of that reckoning. |

So archive is housekeeping: it frees a saved PDF and hides a row. **Deleting** is
what makes a bill never have happened, which is why archive is offered freely and
delete asks first. The doctrine is written at the top of billRepo's analytics
block; every query below it dropped `status = 'active'` (`salesBetween`,
`salesByPeriod`, `salesByMode`, `salesByItemType`, `itemSalesByPeriod`), and so
did all four vehicle queries (`liveMonthFigures`, `listDeliveries`,
`deliveriesByMonth`, `monthsWithData`).

- **The vehicle case is the same argument.** The truck either made the run or it
  did not; archiving the invoice afterwards does not un-drive it. Before the fix
  a month that had covered its EMI could fall back into shortfall because the
  bills had been tidied away. August went from ₹0 / 0 deliveries to **₹2,095 /
  3 deliveries**, and `monthsWithData` recovered its chips — only one month had
  an active own-vehicle bill, so the switcher had almost nothing to show.
- **`totalDue()` was deliberately NOT touched.** Outstanding stayed ₹4,71,806
  across the change, matching the clamped per-customer SQL exactly. Billed and
  Outstanding are now allowed to disagree about archived bills, because they are
  answering different questions — that is the point of the split.
- **The Bills header now totals the rows ON SCREEN**, archived included when they
  are being shown. It counted active only, so with "Show archived" on the two
  tiles contradicted each other: "Showing 10 · with archived" above a total
  covering 8 of them. It is a LIST total — it moves with the search box and the
  500-row cap — and the Dashboard is where takings are answered.
- **The archive sheet no longer says "stop counting towards totals"**, which
  became a lie. It says the bill is hidden from the list and stops counting
  towards what is owed, and that sales figures do not change.
- Verified on device against the same snapshot: Dashboard **₹56,05,226 / 43
  bills** with 40 of them archived, Received ₹51,54,718, Outstanding ₹4,71,806 —
  all three matching SQL run over the pulled database. Vehicle's 6-month chart
  reads own 10 trips ₹6,072 · hired 4 trips ₹2,621, again exact.

**Pulling the database off the emulator, correctly.** Two ways to get a snapshot
that is silently wrong, both hit in one sitting:
- `adb exec-out run-as … cat db > file` in Git Bash **inflates the file with CRLF**
  (122,880 → 131,072 bytes). SQLite still opened it and answered plausibly.
- **`> /sdcard/…` from inside `adb shell` produces a 0-byte file.** Redirect to
  `/data/local/tmp` instead, then `adb pull //data//local//tmp//name` (the
  doubled slashes stop Git Bash rewriting the remote path to `C:/Program Files/…`).
- **Pull `billing.db-wal` alongside**, named `<stem>.db-wal`. op-sqlite runs in
  WAL mode and the `.db` alone is an old checkpoint. To flatten the two into one
  file, open the pair and `VACUUM INTO 'copy.db'`.
- Same for `uiautomator dump` — **write it to `/data/local/tmp`, not `/sdcard`**.
  The `/sdcard` path silently returns a stale or empty file on this emulator, and
  a stale UI dump is the worst kind of evidence: it reads as a real screen.

**Fast Refresh does not re-run a screen's `load()`.** The Bills list sat showing
43 rows it had fetched before those rows were archived, which looked exactly like
the status filter having broken. Switch tabs to force a reload before believing a
screen over the database.

**The Bills header needed a gutter.** `header` spaced its own children with
`gap`, which leaves nothing between the last of them and the list — and the list
begins as an unbroken white surface, so the toolbar pills sat on the edge of the
first bill. A `paddingBottom` on the header is the fix.

#### The emulator's data set

Replaced at the user's request with something small enough to read: **5
customers, 10 bills, 5 in 2025 and 5 in 2026** — ₹5,49,355 billed, ₹3,37,975
received, **₹2,11,380 due**, 4 own-vehicle runs carrying ₹5,600 of freight.
Every mode is represented, and the accounts are deliberately mixed: settled,
part-paid and untouched.

- **Seeded by rewriting the database file, not by shipping a seeder.** The old
  `devSeed.ts` and its Settings section were deleted before release and are not
  coming back. `scratchpad/seed.py` works on a `VACUUM INTO` copy of the real
  file, so the schema and the `schema_migrations` / `import_log` rows come from
  the app itself and cannot drift from what it expects. Install with the app
  force-stopped: `run-as com.billing cp`, then **delete `-wal` and `-shm`** or
  the app replays a journal belonging to the file you just replaced.
- `RKStorage` is untouched, and migration 002 stays guarded, so nothing is
  re-imported on the next launch.
- Verified across every screen after the swap: Dashboard ₹5,49,355 / 10 bills,
  Customers "Total due ₹2,11,380" agreeing with Dashboard's Outstanding to the
  rupee, and Vehicle's May 2026 showing ₹2,200 from 1 delivery with driver pay
  1 × ₹50 — the seeded own-vehicle bill, exactly.

### Charts: year labels, a Quarter range, and tap to read ✅

The user sent two Google-finance charts as the reference: Max labelled in YEARS,
1Y labelled in MONTHS, and a figure appearing where you touch. Their words:
*"multiple years make the chart weird"*, and *"instead of 3 months make it a
quarter"*.

- **The axis labels and the BARS are two different decisions.** This is the part
  that took a second pass. "All" draws **years and nothing else** — one label
  where each year starts, no month names between them — while the bars stay
  monthly. The reference chart works exactly that way: its "Max" view plots
  daily prices under an axis reading only 2018 · 2020 · 2022. Reducing the bars
  themselves to two would have thrown away the shape the chart exists to show.
  `labelMode="anchors"` on both charts draws only the marked buckets; `'auto'`
  thins to fit.
- **The pills are 7 days · 30 days · Quarter · Year · All**, labelled in
  days · days · weeks · months · years. **"Year" is a rolling year to the day** —
  14 Aug 2025 to 14 Aug 2026 — not 365 days back, which is a day out of step
  whenever a leap day falls inside the window.
- **"All" still buckets by month or by YEAR** past `MONTHS_BEFORE_YEARLY` (24),
  decided from the oldest bill on file rather than from the range, which cannot
  know. Under two years the bars are months with a year axis over them; past it
  a bar IS a year.
- **🐞 The chart was skipping periods with no sales.** `GROUP BY` cannot invent
  an empty month, so a quiet March never came back from SQL and the bars either
  side of it sat together as though it had never happened — the axis lied about
  the shape of the year. `fillPeriods` generates every bucket in the window and
  the query fills them in.
- **A bucket that OPENS a year is an `anchor`: always drawn, never thinned.**
  Labels thin out to stop them colliding, so the year marker cannot be left to a
  bar that might not be drawn. In `'anchors'` mode those are the ONLY labels.
- **A year view labels plain months** — `Aug · Oct · Dec · Feb · Apr · Jun ·
  Aug` — with no year substituted in. Every month of a rolling twelve appears
  exactly once, so there is nothing for a year to disambiguate, and a bare
  "2026" sitting where January should be reads as a missing month.
- **Tap any bar or point for the exact figure.** BarChart's header used to say
  "no tooltips" — the shop asked, and they were right: a bar you cannot read is a
  picture of an answer rather than the answer. It stays true to the spirit of the
  rule by appearing only ON DEMAND, so the resting chart is still just shape and
  mix. The readout names the period in full ("May 2026", "Week of 10 Aug 2026"),
  gives the figure UNABBREVIATED (being told "₹1.9L" adds nothing to the height
  you already saw), and on a stacked bar lists the categories inside it. Tapping
  the same bar again closes it — there is no dismiss button, so the bar is one.
- **The line chart picks the NEAREST point, not the one under the finger.** The
  line is 2.5px wide and the dots 4.5px; on a tablet held in one hand, requiring
  a hit on either would make the feature unusable. One Pressable spans the plot
  and the x position chooses the column. It sits OVER the `<Svg>` rather than
  inside it — react-native-svg press handling is unreliable across platforms, and
  a plot-wide target is what the nearest-point rule needs anyway.
- **🐞 The peak figure was rendering as "₹1....".** It was laid out inside its
  own column, and a column on a two-year view is about 40dp wide. It is now
  floated over its bar, clamped to the chart at both ends like the readout, and
  steps aside entirely while a bar is being read.
- **A selection is cleared when the series changes.** Keeping it would move the
  readout onto a different period without the shop touching anything.

**⚠️ `periodKey` in `features/reports/periods.ts` is the JS TWIN of `periodExpr`
in `billRepo`.** SQL decides which bucket a bill lands in; the JS decides which
buckets exist. If they disagree by a day, a bucket the database filled has no
slot to be drawn in and its sales vanish from the chart while still counting in
the totals directly above it. `periods.ts` has no database import for exactly the
reason `parseLegacy.ts` has none — so it can be tested. **23 tests** pin the
pairing, especially the Monday rule (SQLite's `(%w + 6) % 7`, Sunday belonging to
the week just gone). **120 tests total.**

- **🐞 Caught by those tests before it ever ran: `setMonth(+1)` on 31 January is
  31 February, which JS resolves to 3 March — so February never got a bucket.**
  Month and year steps now walk from the 1st. It would have shown up as a month
  silently missing from the chart, and only for ranges that happened to start on
  a 29th, 30th or 31st.

Verified on the emulator across every range:

- **All** — the axis reads `2025` and `2026`, and nothing else, on both charts.
- **Year** — 2025-08-14 to 2026-08-14 to the day: **7 bills, ₹4,27,055 billed,
  ₹2,46,775 received**, matching SQL over that exact window. Axis `Aug · Oct ·
  Dec · Feb · Apr · Jun · Aug` over 13 filled months. (The seeded 14 Aug 2025
  bill sits on the boundary and is included — `BETWEEN` is inclusive.)
- **Quarter** — 13 weekly buckets labelled by their Monday.
- Tapping the trend peak gives **₹1,89,660 · May 2026** — the seeded bill
  exactly — and the same bar on the category chart gives **₹1,86,660**, that bill
  less its ₹800 labour and ₹2,200 freight, as the caption under the chart says it
  should be.

### Final audit before release ✅

Every figure on every screen re-computed straight from the database by a script
that deliberately does NOT reuse the app's own SQL — `scratchpad/audit.py`. A
wrong query cannot agree with itself.

**Everything reconciles.** Dashboard, Bills, Customers, Ledger and Vehicle agree
to the rupee across all five ranges, and thirteen integrity checks pass: every
bill total equals items + labour + freight + old balance, every `items_total`
equals the sum of its lines, no orphaned items or payments, no payment tagged to
a missing bill, no negative or non-integer money, every date well-formed, every
mode and status valid.

**The billing flow, end to end on the device:** 10 bharis of 6 mm, 1000 kg @ ₹50
→ line ₹50,000, labour ₹200, freight ₹500, old balance ₹1,000 → **₹51,700**.
Charging unloading doubled the labour to ₹400 → **₹51,900**, and the breakdown
split into separate loading and unloading rows. Saved, and the stored row is
exactly `items 5000000 + labour 40000 + freight 50000 + old 100000 = grand
5190000` paise, weight held as 1,000,000 grams. Then deleted from Bills, and
every total returned to its baseline.

Three gaps found and fixed in the sweep:

- **🐞 A week with payments but no new bills reported "Nothing in this period".**
  The empty state was `billCount === 0`, so a week in which the shop collected
  ₹36,820 against old bills hid the Received tile holding the very figure that
  made the statement false. Now `billCount === 0 && received === 0`.
- **🆕 A customer could never be deleted.** `deleteCustomer` had existed in the
  repository since step 5, correctly refusing to orphan money — and nothing in
  the UI called it. A name typed by mistake could be renamed or merged, but a
  merge asserts the two are the same person and a rename leaves the wrong
  customer in the list. Long-press a customer → Delete, offered only when they
  have no bills, which is the only case the guard permits.
  - **That menu had to become a `PickerSheet` first.** It was an `Alert` with
    Cancel + Rename + Merge, already at Android's three-button ceiling, so a
    fourth would have been dropped silently — the trap recorded further up.
- **🆕 The app never said which version it was.** Builds reach the shop over
  WhatsApp; if a sideload quietly fails, every screen looks exactly like the
  version they already had. Settings → About now leads with **App version**.
  `src/core/config/version.ts` must be kept in step with `build.gradle` by hand —
  Gradle cannot push a value into the JS bundle without a native module, and both
  files carry a warning pointing at the other.

### Prefetch behind the launch screen ✅

`src/features/launch/prefetch.ts` loads Dashboard, Bills and Customers WHILE the
launch animation plays, so the app opens on figures rather than on spinners.
Before this the animation and the loading happened one after the other: the
splash left, and every tab then started from nothing on first focus.

- Runs as the last link of the startup chain in `TMTBillingApp.tsx`, so `booted`
  — and therefore the launch screen — waits for it.
- **A warm value is consumed ONCE.** `takeWarm()` deletes as it reads, so every
  later focus, save or refresh queries the database as normal. A cache that
  answered twice would show a customer their balance from before the payment they
  just made.
- **Only each screen's DEFAULT view is warmed** — Bills with no search and no
  archived rows, the Dashboard on `DEFAULT_RANGE`. Anything else is a deliberate
  tap, and by then the app is running and a query costs ~10 ms.
- `prefetch()` never rejects, and `clearWarm()` runs if startup fails partway —
  a half-finished startup must not leave half-trustworthy data sitting in a cache.
- **`features/reports/reportData.ts` was extracted for this**: `rangeBounds` and
  the six-query `Promise.all` moved out of `ReportsScreen`, so prefetch and the
  screen call the SAME function. A second copy would drift the first time a figure
  was added, and the symptom would be a dashboard showing one thing on first paint
  and another a moment later.

### Release prep done ✅

- **Backup & restore added** (`core/services/backup.ts`, Settings → Backup). One
  JSON file holding every table, written to the app's own storage and then offered
  to the share sheet — so it can go to WhatsApp. **Restore is additive**:
  `INSERT OR IGNORE` on the primary key inside one transaction, so restoring the
  wrong file can never delete or overwrite a day's billing; the worst case is that
  nothing changes.
  Proven end to end: backed up 101 bills → wiped everything → restored → **333
  records added, ₹64,20,074 across 66 active bills, identical to before**. The 5
  "already here" rows were the settings, which the wipe does not touch.
- **Sharing a file from app-private storage works** — the share sheet opened with
  the backup and offered Drive/Gmail/Quick Share. That also settles the untested
  Share path from step 9; on the real tablet WhatsApp appears in that list.
- **Dev seeder deleted** (`devSeed.ts` and the Settings "Developer" section).
- **AsyncStorage dual-write removed.** `saveBill.ts` writes only SQLite, and
  `features/history/legacyMirror.ts` is gone. **The AsyncStorage DATA is still on
  the device and is never deleted** — migration 002 copied it without touching the
  originals, so the old records remain as a historical safety net.
- **versionCode 1 → 2, versionName "2.0".** Bump this on every build the shop
  installs, or there is no way to tell on the device whether the new APK took.

### 🐞 Fixed: the import was silently shrinking the truck's freight

`parseLegacy.ts` read `ownVehicle: bill.ownVehicle === true`. But the old save
path via Share **omitted `ownVehicle` entirely**, and the old vehicle screen
filtered `b.ownVehicle !== false` — so a bill with the field missing COUNTED
towards the truck. Reading it as `=== true` turned every one of those into "hired
tempo" and would have dropped the shop's freight figures the moment they upgraded.

Now `ownVehicle: bill.ownVehicle !== false`, matching the old screen exactly. Two
tests pin it. **Only an explicit `false` excludes a bill from the truck.**

### What happens to vehicle data on upgrade

| Old AsyncStorage key | Where it lands | Visible? |
|---|---|---|
| `vehicleLiveExpenses` | `vehicle_expenses` | ✅ Yes — Vehicle → Running costs |
| freight (from `savedBills`) | `bills.freight` + `own_vehicle` | ✅ Yes — Vehicle → Freight |
| `vehicleSimTrips` | `vehicle_trips` | ⚠️ Imported and backed up, but **NOT shown** — demo mode was deleted at the user's request |
| `vehicleLive`, `vehicleGoLiveMonth` | `settings` | Vestigial, unused |

Nothing is dropped on import. The demo trips are the one thing the shop cannot see
any more, and restoring that view is a code change, not a data recovery — the rows
are in `vehicle_trips` and in every backup file.

### Why a SEPARATE app cannot import the old data

The user proposed shipping the rebuilt app under a new package name, syncing the
old app's data across, then deleting the old app. It cannot work, and the reason
is the OS, not the code:

```
-rw-rw---- 1 u0_a212 u0_a212  databases/RKStorage    ← no permission bits for "other"
appId=10212                                          ← the app's own Linux UID
$ adb shell cat /data/data/com.billing/databases/RKStorage
Permission denied                                    ← even adb shell is refused
```

Every Android app runs as its own UID and `/data/data/<pkg>/` is readable only by
that UID. A different package is a different UID. **To get data out of the old
app, code has to run INSIDE the old app** — which means updating it, which is the
same-package path already built. There is no permission that changes this, only root.

### First-launch import report (`features/settings/ImportReport.tsx`)

The import used to report only to a console log, so the one question that matters
to the shop — "did my bills come across?" — was invisible. On the first launch
after upgrading, a sheet now shows the counts, states that the old records have
NOT been deleted, and offers **Back up now**, which writes the JSON and opens the
share sheet. Suppressed on a fresh tablet where nothing was imported.

That is what makes the switchover verifiable: if the numbers look wrong, the
AsyncStorage source is still untouched and nothing has been lost.

### Installing over the shop's existing app — the thing that matters

**The data survives.** Installing an APK with the same package name and the same
signing key is an UPDATE: `/data/data/com.billing/` is preserved, AsyncStorage
included, and migration 002 imports it into SQLite on first launch. Verified on the
emulator, where `RKStorage` survived ~10 reinstalls across five days.

**The one thing that would destroy it** is a signing-key mismatch. A different key
makes Android refuse the install (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`). That
failure is harmless — but uninstalling "to make it work" wipes everything, old and
new. **If the install fails, do not uninstall.**

`release` is signed with `app/debug.keystore`, which is committed, so any APK built
from this repo carries the same signature. Compare before installing:
`adb shell dumpsys package com.billing | grep signatures` — the emulator's is
`[51ed3f60]`. Fine for WhatsApp sideloading; a Play Store release would need a real
upload key, and switching keys breaks the upgrade path for the existing install.

### Traps found while building the screens

- **Never put `android_ripple` on a Pressable whose own background can change.**
  On Android the ripple drawable owns the view's native background, so when a
  `variant`/`tone` prop changes on a mounted component the JS `backgroundColor`
  never repaints — but the text colour does. Selected chips kept the old
  background while their label turned white: white on white, text gone. It looked
  like a state bug and was not. `Button`, `Card`, `ListRow` and `NumberPad` now use
  an explicit pressed background instead. The note lives in `Button.tsx`.
- **Rebuilt screens set `options={{ headerShown: false }}`** on their tab, because
  they draw their own `AppBar` and the navigator header was a second title bar.
  The legacy screens still rely on theirs — do not turn it off globally.
- **Android's `Alert.alert` renders at most THREE buttons.** A six-action alert on
  a bill silently dropped Share, Archive and Delete — they were simply unreachable,
  and nothing warned about it. Multi-action menus use `PickerSheet` instead. Only
  reach for `Alert` with two or three choices.

**Loose ends:**
- One test bill (Raju Kumar, ₹71,054) is on the emulator from this verification.
- `src/design/Showcase.tsx` still wraps its demos in `Card`s. It is a gallery, not
  a screen, so it is not wrong — but it no longer demonstrates the hybrid rule.
- The OpenAI key removed from `claude.tsx` is still in git history and may still be
  live. Confirm with the user that it has been revoked.

---

## What the user agreed to

Answers given when the work was scoped:

- **Full rewrite**, not a reskin — restructure into `src/`, real state management,
  typed data layer, consistent navigation, screens rebuilt on top.
- **SQLite** (`op-sqlite`). Their concern was privacy; SQLite is a local file on the
  tablet, identical privacy profile to AsyncStorage, and it removes the 6 MB
  AsyncStorage ceiling that will otherwise start failing writes **silently**.
- **Checkpoint per screen** — build one screen, run it, screenshot it, get approval,
  then move to the next. Do not build everything and reveal it at the end.
- **Visual direction:** they said "pick yourself — they are local businessmen, so
  modern but easy." See the design section in `ARCHITECTURE_AUDIT.md`. Short
  version: light theme (sunlight readability), money is the largest thing on screen,
  56dp touch targets, one accent colour instead of three mode-dependent ones, icons
  always paired with text, big numeric keypad for amounts.
- **Theme: the fintech reference (CURRENT).** The user sent a screen-recording of a
  fintech app (`8e88202e28cfb7e16f1ef1afe9c98eeb.mp4`) and said "i like this design
  build like this". That supersedes two earlier attempts — an indigo close to the
  old `#6C5CE7` (rejected as "the same theme from previous") and an "Ink & Brass"
  cream/brass palette they had picked from four options. **Do not revert to either.**

  The palette originally ran a SPLIT between two strong colours:
  - **ink** `#111113` — things you ACT on: primary buttons, selected pills.
  - **accent** `#3D2FE3` (electric indigo) — things you READ: charts, progress,
    emphasis figures.

  **⚠️ THAT SPLIT IS RETIRED (2026-08-13). `palette.primary` is now the indigo.**
  The user made the raised New Bill button and the focused tab labels indigo, at
  which point the two most action-shaped controls in the app were the accent
  colour — and every remaining ink control (Billing's mode chips, the Own/Hired
  toggle, Add item) read as a leftover of an older theme. Asked directly whether
  to finish the move or revert, they said **"go indigo"**.

  So `primary` and `accent` are the same hue on purpose. Both tokens survive
  because they still MEAN different things — a filled control versus an
  emphasised figure — and splitting them again is a one-line change in
  `tokens/colors.ts` rather than an edit to every call site. What now separates a
  control from a figure is SHAPE: everything tappable is a full pill.

  **`text` (#111113) is a separate token**, so body copy stayed ink and nothing
  had to be search-and-replaced.

  Money keeps its own semantics (green in, red out), and the green Share button
  is deliberately exempt — WhatsApp green is learned, not decorative. Canvas is
  near-white `#F4F4F2` with pure-white cards.

  Form rules taken from the reference: **every tappable control is a full pill**
  (`radius.pill`), cards have a large radius and **no border** — white on near-white
  plus a barely-there shadow is what separates them — and the big money figure sits
  ABOVE its label in grey rather than beside it.
- **Structure: hybrid** — also their call. Flat `Section`s for forms and totals;
  `Card` **only** for things you tap as objects (a bill in History, a customer row,
  a line item). Wrapping form groups in cards produced box-inside-box and cost a
  border, a shadow and 16dp of padding each. Asked directly whether the cards were
  kept out of habit, the honest answer was partly yes.
- **Layout and UX are yours to decide; behaviour is not.** Asked whether the rebuilt
  Billing screen should keep the old flow, they said: *"anything you want based on
  architecture_audit.md — just the internal working and rules should be the same,
  same goes for everything else."* So: redesign the screens freely along the audit's
  direction, but every formula, rounding rule, mode behaviour, and output (invoice
  PDF, print, share, saved data) must match the old app exactly. `pricing.ts` and its
  parity tests are the contract.

---

## Next steps

Sequence and rationale are in `ARCHITECTURE_AUDIT.md` §4. Steps 0–8 are done.
Resume at:
5. Rebuild **Customers + Ledger** ✅ checkpoint
6. Rebuild **History** ✅ checkpoint
7. Rebuild **Reports** (was Sales) ✅ checkpoint
8. Rebuild **Vehicle**, move rates to Settings ✅ checkpoint
9. Settings screen, storage permission fix, release build ✅ checkpoint

### Highest-value architectural change

**There is no Customer entity.** Customers exist only as a free-text `name` string
copied onto every bill. That single gap is why `history.tsx` carries ~130 lines of
hand-written Jaro-Winkler and Levenshtein fuzzy matching, a merge-suggestion dialog,
a "skipped groups" persistence layer, and rename-cascade logic that rewrites every
bill. A `customers` table with stable IDs deletes all of it. Do this early — most
other cleanup depends on it.

### Other traps

- **Money is stored as formatted strings** (`amount: total.toFixed(2)`) and parsed
  back with `parseFloat` in a dozen places. Move to integer paise with a branded
  type; format only at the display edge.
- **No stable IDs.** Bills are keyed by `timestamp`, and deletes match on it.
- **`setInterval(fetchCount, 1000)`** in `TMTBillingApp.tsx` re-parses the entire
  bill array every second forever, to render one number in a tab label.
- **The invoice PDF template is duplicated 4×** (`generatePDF` + `sharePDF` in
  `home.tsx`, both again in the archived `rajhome.tsx`), already diverged — A4 vs A5,
  different summary rows. Collapse to one template.
- **Business rules are inline in JSX**: ₹20/bhari labour, ₹17,100 EMI, ₹50/trip
  driver rate, and the three mode-dependent amount formulas. Extract to
  `core/services/pricing.ts` and make the rates editable in Settings.
- **`MANAGE_EXTERNAL_STORAGE`** in `AndroidManifest.xml` will get the app rejected
  from the Play Store, and `requestLegacyExternalStorage` is a no-op on Android 11+.
  Changing this will break the current PDF save path, so do it deliberately in step 9,
  not opportunistically.
- **69 distinct hardcoded hex colours**, no theme. `themeColor` is defined three
  different ways in three files. In `home.tsx` it is referenced at line ~96 before
  its declaration at line ~137 — a TDZ crash waiting for whoever first uses that
  `theme` object.
- **`LogBox.ignoreLogs`** in `home.tsx` hides two real warnings ("Text strings must
  be rendered within a `<Text>`" and missing list keys). Fix the causes, drop the
  suppression.

---

## Review backlog (raised by the user after step 9)

Their words, with my assessment. **Nothing here is started yet** — we agreed to work
through it step by step. Verdicts marked 🐞 are defects, 💡 are design changes.

| # | Item | Verdict |
|---|---|---|
| 1 | Customers and History serve the same purpose — should they be separate? | 💡 **Fair challenge.** The split is deliberate (Customers = who owes what; History = what was billed when) but both are money-by-customer lists, and 6 tabs is a lot for one shop. Worth deciding together, not unilaterally. |
| 2 | Delete demo mode in Vehicle — it was for testing | 💡 **Agreed, with a check first.** Demo existed to model the truck before buying it. Confirm the shop is live and that no demo trips are worth keeping before deleting the code and the `vehicle_trips` table. |
| 3 | Generate ~100 records across all categories; check every tab and History load time; stream if slow | ✅ **Correct, and the biggest gap.** Everything so far is verified against ONE bill. `FlatList`/`SectionList` already virtualise and `listBills` caps at 500, but that is theory until measured. **Do this first — it will confirm or kill items 10, 11 and 12.** |
| 4 | Swipe left/right to delete and edit bills, like the earlier version. Also: editing bills does not exist | 🐞💡 **Right on both.** Editing a saved bill is genuinely missing — an accidental bill can only be deleted and re-entered. Swipe is the faster affordance and it is what their hands already know. |
| 5 | Changing bharis after rate does not change the amount | ⚠️ **Partly expected, and still bad UX.** In TMT mode the line amount is `weight × rate` — bharis only drives LABOUR, so the line total genuinely should not move. But labour is invisible until the item is added, so it reads as broken. Needs either a visible labour preview or a clearer layout. Verify cement mode separately, where `bharis × rate` MUST react. |
| 6 | Removing an added item should not be a tap-then-confirm | ✅ **Correct**, same fix as 4. |
| 7 | Freight and old balance open a whole screen — too much | ✅ **Correct.** Inline numeric fields, keeping the big keypad for the amount sheets that earn it. |
| 8 | After print, ask whether to save the bill | ✅ **Correct — this was the old flow** (`home.tsx` printed, then asked "Save Bill?"). I replaced it with an explicit Save button and lost their muscle memory. |
| 9 | The dialog after saving a bill is boring | ✅ **Correct.** It is a system `Alert`. Should be a proper success sheet in the design system. |
| 10 | "All" and "3 months" do not work in the chart; redesign it properly | ⚠️ **Needs 100 records to diagnose.** The chart hides itself below 2 data points, which with one bill is every range. Whether month grouping is genuinely broken is unknown. Redesign is welcome regardless. |
| 11 | "By category" only shows Sariya although cement and hardware bills exist | 🐞 **Real defect, and I know the cause.** "By category" groups by `bills.mode` — ONE value per bill — while "What sold" categorises per ITEM. A bill whose mode was switched before saving is filed entirely under the last mode. Category should be derived from the item rows, like "What sold" already does. |
| 12 | Reports tab does not scroll | 🐞 **Believable defect**, likely a flex/height issue in `Screen`+`Section`. Reproduce with real data. |
| 13 | Vehicle: allow deleting accidental trips | ⚠️ **Already implemented** — tap a trip → "Remove this trip?". That they asked proves the affordance is invisible, which is item 6 again. Make it visible rather than adding a second mechanism. |

**Suggested order:** 3 (data first, it settles 10/11/12) → 11, 12, 5 (defects) →
4, 6, 13 (the interaction model, one change) → 7, 8, 9 (billing flow) → 10 (chart
redesign) → 2, 1 (structural, needs decisions).

### Item 3 done — 100-record load test ✅

`src/core/db/devSeed.ts` (TEMPORARY, with buttons in Settings → Developer) seeds
100 bills / 199 items / 13 customers / 8 trips through the REAL repositories, so
it exercises the same path a live save takes. **Delete it and its Settings section
before release.**

**Performance is a non-issue.** No streaming or pagination needed.

| Measure | Result |
|---|---|
| Seed 100 bills through `createBill` | 2.1 s (~21 ms/bill) |
| History load, 102 bills | **131 ms** |
| Scrolling History / Reports / Customers | Smooth; lists already virtualise |

**Cross-screen figures reconcile**, which is the real prize: Reports "All" billed
₹94,26,398 = History billed; Reports "Still out" ₹49,24,944.31 = Customers total due.

**Confirmed defects:**
- **#10 chart ignores the range — root cause found.** `rangeBounds()` returns
  `groupBy: 'day'` for both 30 days and 3 months (`days > 90` is false at exactly
  90), and `ReportsScreen` then does `series.slice(-14)`. So both ranges render the
  **same last-14-days chart**. Year and All group by month and are correct.
- **🆕 "Still out" can go negative and render green.** Not on the user's list.
  Billed-in-window minus received-in-window compares different populations —
  payments in the window settle bills from outside it. At 30 days it showed
  **−₹19,91,980.69 in green**. The comparison itself is wrong, not just the colour.

**Not reproducible as reported (but the underlying flaw in 11 is real):**
- **#11 by-category** renders all three correctly with clean data (Sariya 71% /
  Cement 25% / Hardware 3%). The flaw stands though: category comes from
  `bills.mode` — ONE value per bill — while "What sold" categorises per item. A
  bill whose mode was switched after adding items files entirely under the last
  mode, which is almost certainly what the user saw. Fix: derive from item rows.
- **#12 Reports scrolling** works with 100 records. With one bill the content fit
  the screen, so there was nothing to scroll.
- **#5 cement reacts correctly** — 2010 bags × ₹350 updated live to ₹7,03,500. In
  TMT mode bharis genuinely does not move the line amount (it drives LABOUR only),
  which is the original formula. The real problem is that labour stays invisible
  until the item is added.

### Handing the APK to the shop

1. Build: `cd android && ./gradlew.bat assembleRelease`
   → `android/app/build/outputs/apk/release/app-release.apk`
   **For the EMULATOR, add `-PemulatorAbi=1`** — see the ABI note below. Without
   it the build spends ~15 minutes per ARM ABI compiling code the emulator
   cannot run, and then installs nothing.
2. **Before installing, tell them to back up from the OLD app if it has that
   button** — the first version they get will not, so the safety net for THIS
   switchover is the fact that an update preserves data, not the backup feature.
3. Send the APK on WhatsApp. They tap it and allow "install from unknown sources".
4. If Android says the app is not installed / signatures do not match, **stop and
   do not uninstall** — see the signing note above.
5. First launch imports the old AsyncStorage data automatically and logs
   `[db] imported N customers, N bills…`. It runs once.
6. Then teach them **Settings → Back up my data → send to yourself on WhatsApp**,
   ideally weekly. That is the thing that makes a lost tablet survivable.

### 🐞 ABI filters: a build type can ADD an ABI but never SUBTRACT one

`app/build.gradle` used to declare `abiFilters "arm64-v8a", "x86_64"` in
`defaultConfig` and `"arm64-v8a", "armeabi-v7a"` in `release`, with a comment
saying release "strips" x86_64. **It does not.** AGP takes the UNION of the two,
so release actually built all three, and no command-line flag could narrow it —
`-PreactNativeArchitectures=x86_64` reaches React Native's own Gradle plugin and
the third-party libraries but never the app module. A release build for the
emulator therefore sat compiling `arm64-v8a` for a quarter of an hour and then
produced an APK the emulator could not run.

`defaultConfig` now declares **no** `ndk` block at all; each build type declares
its own complete list, which is the only place the choice can actually be
honoured:

```
./gradlew.bat assembleRelease                 → arm64-v8a + armeabi-v7a   (the shop)
./gradlew.bat assembleRelease -PemulatorAbi=1 → x86_64 only               (this emulator)
```

To check what a change resolved to without waiting for a build:

```bash
./gradlew.bat -I probe.gradle help --console=plain
```

with `probe.gradle` containing a `gradle.afterProject { p -> … p.android.buildTypes.release.ndk.abiFilters … }`.
Note that `--dry-run` is useless here: AGP creates `configureCMake…[abi]` tasks
for every ABI the NDK knows about regardless of the filters, so the task list
looks identical either way.

## Working agreements

- **Migrations must be additive and reversible.** This is a live business with real
  billing data on one tablet and no backup. Import from AsyncStorage; do not delete
  the source until the user confirms the new build is correct.
- Verify before claiming done. A full Metro bundle is slow — parsing the touched
  files with `@babel/parser` is a fast first gate, then build for real on device.
- Ask before scope changes. The user chose checkpoints specifically so they can see
  each screen before the next one starts.

---

## Round 2 — the shop's report after the first release build

Their list: sound and vibration dead on the release APK, editing a bill dead on
the release APK, a fixed delivery-location list, Own/Hired mandatory, a mandatory
customer mobile number, the letterhead picker gone, and customer autocomplete.

### 🐞 Editing a bill did nothing — a route name that no longer existed

`HistoryScreen.handleAction` called `navigation.navigate('Billing', …)`. The tab
is called **`NewBill`** — it was renamed when the raised action button landed
(Dashboard · Bills · ⊕ New Bill · Customers · More) and this one call site kept
the old name.

**React Navigation answers a request for a route that does not exist by doing
NOTHING.** No throw, no red box, nothing in logcat. The sheet closed and the shop
stayed on the list, which is exactly how it was reported. Route names are plain
strings, so neither TypeScript nor the tests could see it.

- It was never release-specific. It had been broken since the navigation rebuild;
  release is simply where the shop met it.
- Reproduced on device before fixing and verified after: Bills → tap a bill →
  Edit now opens "Edit bill" with the customer, items, freight and vehicle
  restored, and the tab button reading "Update".
- **The other two `navigate()` call sites were checked** — both target `Ledger`,
  which is a real stack route.
- Worth doing one day: a typed route map so a bad name cannot compile. Not done
  here because `TMTBillingApp.tsx` sits outside `tsconfig.src.json`, so the
  declaration and the call sites cannot yet be checked against each other.

### Sound: works in release, and the report is still real

Rebuilt as a release APK, installed on the emulator, and instrumented the native
module. **All 11 sounds load (`status=0`) and `play` reaches SoundPool** — so the
release build itself is fine.

Two things were learned on the way, both worth keeping:

- **The Dashboard range pills never had a sound at all.** `feedback.` does not
  appear anywhere in `ReportsScreen.tsx`; the `chart` sound is on the VEHICLE
  screen's range pills. My first probe used the Dashboard pills, measured
  silence, and nearly "confirmed" the bug. **Check the control you are testing is
  actually wired before concluding anything from silence.**
- **`res/raw/` does not exist in a release APK.** AGP shortens resource paths, so
  the files ship as `res/1j.wav`, `res/Ym.mp3` and so on. They are still `Stored`
  (uncompressed) and `R.raw.<name>` still resolves — but `unzip -l | grep res/raw`
  on a release APK returns nothing and looks exactly like the assets having been
  dropped.

**What changed, and why, given it could not be reproduced:**

- **`USAGE_ASSISTANCE_SONIFICATION` → `USAGE_MEDIA`.** Sonification is the
  "correct" usage for UI feedback and was chosen so that silencing the tablet
  silences the app — but it is ALSO gated by the device's **"Touch sounds"**
  setting, which a lot of tablets ship with off. With that switch off the
  platform drops every one of these sounds, silently, while the app's own
  Settings switch still says "on". The app was promising something the OS was
  refusing. The in-app switch is the promise the shop can see, so it has to be
  the one that decides.
- **The native module is resolved on FIRST USE, not at import time.**
  `feedback.ts` is imported by every screen, so at import time it could run
  before the native registry is ready — and a lookup that runs too early caches
  `undefined` for the life of the process, killing both channels at once with no
  error. That is the only single fault that would match "sound AND vibration are
  both dead", so it is closed off whether or not it was the cause.
- **Settings now says what the device can actually do**: `capabilities()` reports
  the module state, how many sounds decoded, and `hasVibrator`. Plenty of budget
  Android tablets have **no vibration motor**, in which case that switch could
  never have worked, and the row now says so instead of pretending. The emulator
  reads `11 of 11 sounds ready · vibration supported`.

**If it is still silent on the tablet, Settings → About → App version is the
first thing to check.** It must read **2.3 (build 5)**. An APK that failed to
sideload leaves every screen looking identical to the version already installed.

### The billing screen the shop asked for

- **Letterhead picker removed; every new bill is issued under `Quotations`**
  (`DEFAULT_BILL_HEADER`). It asked a question whose answer never changed, and a
  wrong tap put another business's name on an invoice. **Bills already SAVED
  under "Moira TMT" or "Z&H Steels" keep theirs and reprint under it** — the
  other two headers stay in `BILL_HEADERS` for exactly that. Putting the picker
  back is a few lines.
- **Delivery location is a fixed list** — Bargonda, Dongargoan, Mhow, Naya Mhow,
  Gawli Palasia (`DELIVERY_LOCATIONS`). Free text made "Mhow", "mhow" and "MHOW"
  three destinations on the Vehicle screen for three trips to one place — the
  same argument that turned customers into a table. Still optional, and tapping
  the chosen chip again clears it.
  - **A location already on a bill is shown even when it is not on the list.**
    Older bills carry "Moira", "Chandrakona", "Ghatal". Without this the chip row
    showed nothing selected while the caption named a destination, and saving
    would have quietly dropped it. Caught on device while testing Edit.
- **Own/Hired is two buttons with nothing preselected, and the bill cannot be
  saved until one is chosen.** It used to default to Own. A toggle always shows
  an answer, so "nobody has decided" and "Own" looked identical — and this
  decides whether the run counts towards the truck's EMI and whether the driver
  is paid for it. Two buttons can both be unselected, which a toggle cannot.
- **Mobile number, required.** Stored on the CUSTOMER, not the bill — it is how
  you reach them about any of their bills. Normalised to ten digits, so
  `+91 98765 43210` and `9876543210` are one number. Only written when non-blank
  and changed, so saving a bill can never blank a number already on file, and a
  failure to save it never fails the bill.
- **Customer autocomplete** (`searchCustomersByPrefix`). Typing offers existing
  customers and picking one fills in their number. `normalized_name` being UNIQUE
  already stops casing splitting an account, but "Vijay" and "Vijay Kumar" still
  can, and nothing warned at the moment of typing. A PREFIX match, not a
  contains: "v" offering every name with a v anywhere would bury the intended
  one, and `LIKE 'x%'` is the form the index can answer.
- **The reminder now opens THAT customer's WhatsApp chat** (`wa.me/91…`) instead
  of the share sheet's contact picker. Picking the wrong Raju sends one customer
  another customer's balance. Falls back to the share sheet when there is no
  number — which is every bill written before this build.

Verified end to end on a RELEASE build with 10 seeded bills: typed "S" → offered
"Sk Traders · No number on file" → picked it → typed a number → 10 bharis,
1000 kg @ ₹50 → **Add item · ₹50,000** → Save refused with "Own or hired?" →
chose Own → **Bill saved ₹50,200** (₹50,000 + ₹200 labour). Then a new bill,
typed "Sk", and the suggestion read **"Sk Traders · 9876543210"** and prefilled it.

### `run-as` does not work on a release APK

`run-as: package not debuggable` — so the database cannot be pushed, pulled or
inspected while a release build is installed. To seed a release build: install
the DEBUG apk, `run-as` the database into place, then `adb install -r` the
release APK over it. **Installing over the top preserves the data**, which is the
same property the shop's upgrade path depends on.

### Still open

- **Sound on the shop's actual tablet is unconfirmed.** It could not be
  reproduced here; the changes above close the two plausible device-side causes
  and make the third (a stale APK) readable from Settings → About.
- The two Jest suites that fail are the React Native CLI's boilerplate
  `__tests__/App.test.tsx` and the empty legacy `test.tsx` at the repo root.
  Neither is app code. **120 real tests pass.**
- The APK is ~122 MB, and four heavy dependencies are installed but imported
  nowhere: `@shopify/react-native-skia`, `victory-native`, `react-native-chart-kit`
  and `@react-native-community/blur`, plus `react-native-view-shot`,
  `react-native-picker-select`, `react-native-file-viewer` and
  `@react-native-picker/picker`. Charts are drawn with Views and
  `react-native-svg`. Removing them should cut the download substantially, which
  matters when the build reaches the shop over WhatsApp.

### 🐞 The APK shipped FOUR ABIs, and was double the size it should be

`buildTypes.release.ndk.abiFilters` said `arm64-v8a, armeabi-v7a`. The APK
contained **arm64-v8a, armeabi-v7a, x86 AND x86_64** and weighed 122 MB. `x86`
was never named anywhere in `build.gradle`, so this was not stale output from an
emulator build — it was never being filtered at all.

**`ndk.abiFilters` only governs native code AGP builds ITSELF.** Libraries that
arrive prebuilt inside AAR dependencies — which is almost every `.so` here — are
copied straight through by `mergeNativeLibs`. Confirmed by listing
`build/intermediates/merged_native_libs/release/*/out/lib/`: the merge step was
producing all four before packaging ever ran.

Two separate mechanisms were needed, because they own different libraries:

| Owner | Controlled by |
|---|---|
| Third-party AAR libs (op-sqlite, reanimated, svg, …) | `packagingOptions.jniLibs.excludes` in `app/build.gradle` |
| **React Native's own** (`libreactnative.so`, `libhermes.so`, `libjsi.so`, …) | **`reactNativeArchitectures` in `gradle.properties`** |

The first alone took the APK to 85 MB and left 6 files per x86 ABI — RN's core,
21 MB of it, which `packagingOptions` did not touch. Both together:

**122 MB → 64 MB**, `x86: 0 files, x86_64: 0 files`.

`packagingOptions` is not per-build-type, so **the `-PemulatorAbi=1` flag now
decides the target for every build type in the invocation**, and an emulator
build needs both flags:

```
./gradlew.bat assembleRelease                                        → arm64-v8a + armeabi-v7a
./gradlew.bat assembleRelease -PemulatorAbi=1 -PreactNativeArchitectures=x86_64  → x86_64
```

Check what actually shipped, every time — the config is not evidence:

```
for a in arm64-v8a armeabi-v7a x86 x86_64; do
  echo "$a: $(unzip -l app-release.apk "lib/$a/*" | tail -1 | awk '{print $2}') files"
done
```

### Location became a field with a list, not chips

The shop asked for it to work like the customer-name box. The chip row took a
band of screen whether or not a delivery was involved, and could only ever offer
the five places on the list.

- **A CONTAINS match, unlike customer names** — the list is five entries long so
  there is nothing to bury, and typing "mhow" should find "Naya Mhow". Customer
  names stay a PREFIX match, where "v" matching every name with a v anywhere
  would drown the intended one.
- **Anything typed is still accepted.** Older bills carry "Moira",
  "Chandrakona", "Ghatal", and those places are real.
- Verified on device: typing `mhow` offered **Naya Mhow** (with "Mhow" itself
  correctly dropped as an exact match), and picking it filled the field.

### Swipe left to delete in the Ledger

Same gesture, same side and same component as the Bills list — a shop that has
learned it there should not have to learn something else here. Both row kinds
swipe: a payment (which already had a tap-to-remove flow) and a **bill**, which
had no delete on this screen at all.

- **Both still ask.** A bill carries its items, labour and freight and has no
  undo here; the sheet says the balance AND the sales figures will change, and
  that payments already recorded are not deleted.
- Tapping still does what it always did — settle the bill, remove the payment —
  so nothing became gesture-only.
- Verified on device: swiped a ₹50,200 bill off Sk Traders' ledger →
  **3 bills → 2, billed ₹3,58,935 → ₹3,08,735, balance ₹1,39,860 → ₹89,660.**
  Both figures moved by exactly the bill's total.

### No, the seed data does not ship

Asked directly, and worth recording because it is checkable rather than a
promise. The seeded database lives only in the emulator's app-private storage;
it was installed with `run-as`, never through the build.

```
unzip -l app-release.apk | grep -iE "\.db|\.sqlite|RKStorage|seed"   → nothing
```

A fresh install starts empty. On the shop's tablet the app opens on THEIR data,
because installing over the top preserves `/data/data/com.billing/`.

### Sound on the emulator

`dumpsys audio` confirms the app's SoundPool now registers as
`usage=USAGE_MEDIA`, and the instrumented build proved `play` reaches SoundPool
with `loaded=true`. What that does NOT prove is audibility: an emulator only
makes noise if its audio is routed to the host, and this AVD's media volume sits
at **5 of 15**.

**Vibration cannot be tested on an emulator at all.** There is no motor. It
reports `hasVibrator() == true` and produces nothing, which is precisely the
false-confidence case the Settings capability line exists to expose on real
hardware.

### The delivery list grew to 23, and suggestions now wait for a letter

The shop sent their real list of villages. Three already existed under a
different spelling, and keeping both would have recreated by hand exactly what
free text used to do by accident — two rows on the Vehicle screen for one place:

| Was | Now | Why |
|---|---|---|
| Bargonda | **Badgonda** | the shop's own spelling wins |
| Dongargoan | **Dongergaon** | the shop's own spelling wins |
| Gawli Palasia | Gawli Palasia | same place, only the capital P differed |

**Dropping the old spellings loses nothing.** A bill already carrying one is
still shown and still saved, because the field accepts anything typed and
`locationMatches` never filters out what a bill already says. The seeded bills
carry "Moira", "Chandrakona", "Ghatal" and a third spelling, "Dongargaon", and
all of them still display.

Title Case throughout and alphabetical, so two dozen entries read as one list
and can be scanned.

- **The list stays closed until a letter is typed.** Offering all 23 on focus put
  a slab of village names between Freight and the bill total on every bill —
  including the counter sales that have no delivery at all. Capped at 6 matches;
  one letter is normally enough to get inside that.
- Verified on device: focused and empty offers nothing; typing `kh` offers
  **Bhatkhedi · Borekhedi · Gujerkheda · Harniyakhedi · Khan Colony** — the
  contains match reaching the middle of a name, which a prefix match would miss.

### 🐞 Slimming the APK broke `run-android`: "Billing keeps stopping"

Narrowing `reactNativeArchitectures` in `gradle.properties` to the ARM pair is
what took the release APK from 85 MB to 64 MB — and it also silently broke the
command a developer types all day. `npx react-native run-android` builds a DEBUG
APK using that same default, so it produced an emulator build with an **empty
`lib/x86_64/`**. It installed happily and then died on launch:

```
java.lang.UnsatisfiedLinkError: dlopen failed: library "libop-sqlite.so" not found
    at com.op.sqlite.OPSQLiteModule.<clinit>(OPSQLiteModule.kt:116)
```

Which the shop sees as "Billing keeps stopping", and which looks nothing at all
like a build-configuration problem.

**The property is back to all four ABIs, and the narrowing moved to the release
COMMAND LINE**, where it cannot reach everyday work:

```
./gradlew.bat assembleRelease -PreactNativeArchitectures=armeabi-v7a,arm64-v8a
./gradlew.bat assembleRelease -PemulatorAbi=1 -PreactNativeArchitectures=x86_64
```

**ABI selection needs BOTH flags because it is two mechanisms owning different
libraries** — this is the thing to remember:

| Owner | Flag |
|---|---|
| The app + its AAR dependencies (op-sqlite, reanimated, svg, …) | `-PemulatorAbi` → `abiFilters` + `packagingOptions` |
| React Native's own core (`libreactnative.so`, `libhermes.so`, `libjsi.so`) | `-PreactNativeArchitectures` |

Neither one alone is enough, and a default that is right for one build type is
wrong for the other. **Diagnosing this from the device is one command** — the
extracted library directory does not lie:

```
adb shell ls /data/app/*/com.billing-*/lib/x86_64/    → empty means this exact bug
```

Verified after the fix: `lib/x86_64/` in the emulator APK carries all 20 libraries
including `libop-sqlite.so`, the app launches with **0 fatal exceptions**, and
`[db] sqlite holds 10 bill(s), ₹2,11,380 outstanding` — the seeded data survived
the reinstall, as an update should.

### The shop's APK is UNIVERSAL now — and that is a testing decision, not a size one

An ARM-only release is smaller: 64 MB against 122 MB. It is also **untestable
here**, and that turned out to matter far more than the megabytes.

The emulator is x86_64. With an ARM-only release, everything was verified on a
SEPARATE x86_64 build and the ARM file went to the shop on the assumption it
behaved the same. That assumption broke twice in one day:

- `abiFilters` silently failed to filter AAR libraries, shipping four ABIs;
- narrowing the ABI list shipped an APK whose `lib/x86_64/` was empty, which
  installed fine and died on launch with `libop-sqlite.so not found`.

Both were PACKAGING faults. A packaging fault is invisible in the source, and
invisible in a green build log — the only thing that catches one is installing
the actual file and watching it start. So the release now carries every ABI, the
emulator runs the same bytes the tablet gets, and the size is accepted. The user
was asked directly and said size is not a problem.

If size ever becomes one again, the way back is a per-ABI **split**
(`splits { abi }`), which still produces a testable x86_64 artefact — NOT an
ARM-only universal build.

```
./gradlew.bat assembleRelease                 → all four ABIs, ~122 MB (the shop)
./gradlew.bat assembleRelease -PemulatorAbi=1 -PreactNativeArchitectures=x86_64
                                              → x86_64 only, for fast iteration
```

**Cross-check of the exact file being sent** — `md5 ecd3085aad39ff822509dcaa6d066cc9`,
installed on the emulator and driven through the app:

| Checked | Result |
|---|---|
| Native libs | 20 per ABI × 4; `libop-sqlite`, `libreactnative`, `libhermes`, `libworklets` present in **every** ABI |
| Launch | 0 fatal exceptions · `[db] sqlite holds 10 bill(s), ₹2,11,380 outstanding` |
| Dashboard / Bills / Customers | ₹5,49,355 · 10 bills · ₹2,11,380 due — all three agree with the DB line |
| Vehicle | Aug 2026, ₹17,100 EMI, month chips back to Feb 2025 |
| Settings | `2.6 (build 8)` · `11 of 11 sounds ready · vibration supported` |
| Billing | typed "Sk" → suggestion with **9876543210 prefilled** → 10 × 1000 kg @ ₹50 = **₹50,000** → typed "kod" → **Koderia** → Own → **saved ₹50,200** |
| Ledger swipe-delete | removed that bill; 3 bills → 2, billed −₹50,200, balance −₹50,200 |
| Data after it all | back to the baseline ₹5,49,355 / 10 bills exactly |

**Testing on the real artefact is the point.** Every previous round verified a
proxy build; this is the first release APK that was itself installed and driven
before being handed over.

### Selecting several bills at once ✅

Long-press any row, or tap **Select**. The toolbar is REPLACED rather than
extended — "Show archived" and "Archive paid" act on the whole list, and putting
two different scopes in one row invites acting on the wrong one. Rows do not
swipe while selecting: a swipe that pays one bill while four others are ticked
cannot be read unambiguously, and both gestures want the same drag.

- **🐞 It exposed that the two screens had already drifted.** Bills capped a
  payment at what the customer still owed and tagged it to the bill; the
  **Ledger recorded the bill's full total, uncapped and untagged**. So settling a
  part-paid bill from the Ledger pushed the account into CREDIT — money the shop
  owes BACK — and the untagged payment meant Bills could not show that bill as
  paid. Both now go through `core/services/settlement.ts`.
- **`settleBills()` is STRICTLY SEQUENTIAL, and that is correctness.** The cap is
  READ from the database, so six bills for one customer computed in parallel all
  read the balance from before any of them was written. Awaiting each in turn is
  what makes the second read see the first result — the same guarantee
  `payQueue` gives a burst of swipes.
- `settlementRule.ts` holds the pure part with **no repository import**, for the
  same reason `parseLegacy.ts` and `periods.ts` have none. 7 tests.
- **The Ledger has no undo bar; Bills has one.** Both paths confirm on a sheet
  first, so neither is gesture-only — but the asymmetry is real and worth
  closing if the shop ever asks.

Verified on the release APK: two bills totalling **₹51,600 against an account
owing ₹24,000 recorded exactly ₹24,000**, balance ₹0, nothing in credit.

### Delivery locations now GROW with use ✅

The shop's ask: *"any new location added must be included in the list of saved
locations"*. The curated list alone meant a village they had started covering had
to be retyped in full on every bill until someone shipped a new APK.

- **`billRepo.listUsedLocations()`** reads the distinct places off the bills, and
  `core/services/deliveryLocations.ts` merges them with `DELIVERY_LOCATIONS`.
  Using a place is what remembers it — no new table, no new setting.
- **No `status` filter on that query.** It is neither an analytics nor a balance
  question but a VOCABULARY: archiving an invoice does not un-deliver the goods,
  and a place the shop has been to is still a place it can go.
- **The curated spelling WINS a collision**, case- and whitespace-insensitively.
  That is what stops the new feature quietly undoing the old one: typing "mhow"
  in a hurry must not put a second Mhow beside the list's, or the Vehicle screen
  gets two rows for one village again — which is the whole reason the field
  stopped being free text.
- **⚠️ It does NOT fold genuinely different spellings, and must not.**
  "Dongargaon" on an old bill now appears beside the curated "Dongergaon".
  Merging on fuzzy similarity is exactly the machinery deleted when customers
  became a table — it guesses, and a wrong guess files a delivery against the
  wrong village. Curating the list stays a human job.
- Loaded on focus and refreshed after a save, not on every keystroke — a database
  round trip inside the typing loop, for two dozen strings, buys nothing.
- 13 tests. Verified on device: typing `moi` offers **Moira** and `chand` offers
  **Ambachandan** (curated) and **Chandrakona** (from a bill) together.

### The Ledger is two columns — bills left, payments right ✅

The shop's words: the two "look almost similar". They were the same card in the
same shape, told apart by an icon and a small caption.

- **Still ONE chronological list.** The sequence — billed, part paid, billed
  again — IS the ledger. Two independently scrolling lists would let a payment
  sit visually beside a bill it had nothing to do with. So a row keeps its place
  in time and moves sideways; the empty half keeps both columns in step.
- **The icons went.** Which column a row is in says what the icon said, and half
  a tablet's width is better spent on the date and the figure.
- The date now leads both kinds, so the columns read against each other down the
  page. `BILLS` / `PAYMENTS` headings label the sides — without them the layout
  is two ragged columns and the reader infers the rule from colour, which is the
  problem this was meant to fix, moved rather than solved.
