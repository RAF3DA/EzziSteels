# Ezzi Steels — Billing

A billing app for an Indian steel / cement / hardware business, built for **one
Android tablet in one shop**. No server, no accounts, no sync — everything lives
in a SQLite file on the device.

The shop bills daily, prints to a small-format printer, shares invoice PDFs on
WhatsApp, and tracks who owes money. Invoices carry Hindi text.

React Native 0.80 · React 19.1 · TypeScript 5 · op-sqlite · React Navigation 7

---

## Screens

| Tab | What it answers |
|---|---|
| **Billing** | Write a bill — TMT / Cement / Hardware, labour, freight, old balance → PDF, print, share |
| **Bills** | What was billed and when. Swipe to edit, delete, or mark paid |
| **Customers** | Who owes what. Tap through to a per-customer ledger and statement |
| **Dashboard** | Billed vs received over 7 days / 30 days / quarter / year / all, with charts |
| **Vehicle** | Freight earned by the shop's own truck against its EMI |
| **Settings** | Rates, sound & vibration, backup & restore, app version |

Vehicle and Settings sit behind the **More** button on the tab bar.

---

## Getting started

```bash
npm install --legacy-peer-deps
```

`--legacy-peer-deps` is required: `react-native-print` declares a
`react-native-windows` peer wanting React 19.2 against this project's 19.1.
`react-native-windows` is not installed and the app is Android-only.

```bash
npm start                 # Metro
npm run android           # debug build onto a connected device or emulator
npm test                  # 120 unit tests
npm run typecheck         # tsc over src/
```

### Release build

```bash
cd android && ./gradlew.bat assembleRelease
```

→ `android/app/build/outputs/apk/release/app-release.apk` (~122 MB, **all four
ABIs**).

The release APK is deliberately universal. An ARM-only build is half the size,
but the emulator is x86_64, so an ARM-only release can never itself be run
before it is handed over — every check would be against a different artefact.
Two packaging faults have already shipped that way, and a packaging fault is
invisible in the source and in a green build log. The only thing that catches
one is installing the actual file and watching it start.

For fast iteration on the emulator, both flags are needed — ABI selection is two
mechanisms owning different libraries. `-PemulatorAbi` drives `abiFilters` and
`packagingOptions` for the app and its AAR dependencies;
`-PreactNativeArchitectures` is the only thing that reaches React Native's own
`libreactnative.so` and `libhermes.so`:

```bash
cd android && ./gradlew.bat assembleRelease -PemulatorAbi=1 -PreactNativeArchitectures=x86_64
```

⚠️ Do **not** narrow `reactNativeArchitectures` in `gradle.properties` to slim
the APK. `npx react-native run-android` reads the same default and will build an
emulator APK with an empty `lib/x86_64/`, which installs fine and then dies with
`library "libop-sqlite.so" not found`.

Always check what actually shipped — the config is not evidence:

```bash
for a in arm64-v8a armeabi-v7a x86 x86_64; do
  echo "$a: $(unzip -l app-release.apk "lib/$a/*" | tail -1 | awk '{print $2}') files"
done
```

Bump `versionCode` / `versionName` in `android/app/build.gradle` **and**
`src/core/config/version.ts` together on every build the shop installs. Settings
→ About shows the version, which is the only way to tell on the tablet whether a
sideload actually took.

---

## Architecture

```
src/
  core/
    db/            schema, connection, migrations (incl. the AsyncStorage import)
    models/        branded Paise money, ids, customer-name normalisation
    repositories/  customerRepo · billRepo · paymentRepo · vehicleRepo · settingsRepo
    services/      pricing · invoice template · statement · backup · feedback
    config/        rates, item types, letterheads, version
  design/          tokens, theme, and ~25 components — the only source of colour,
                   spacing, type and motion. Feature code imports nothing else.
  features/        billing · bills · customers · reports · vehicle · settings · launch
```

Three rules the codebase holds to:

- **Money is integer paise**, branded as `Paise`, formatted only at the display
  edge. It was formatted strings parsed back with `parseFloat` in the version
  this replaced.
- **No arithmetic in a screen.** Every figure comes from `core/services/pricing.ts`,
  whose parity tests re-implement the original float expressions and assert the
  integer versions agree.
- **Analytics count archived bills; balances do not.** "What did this shop sell?"
  is history and does not change. "What is owed right now?" is exactly what
  archiving takes a bill out of.

Payments belong to the **customer**, not to an invoice — the shop takes ₹20,000
against an account, not against bill #4. `payments.bill_id` records which bill
the shop was pointing at, for display only; no balance reads it.

---

## Data

One SQLite file, `billing.db`, in the app's private storage. Migrations are
additive and non-destructive, and run once at startup.

The first launch after upgrading from the original AsyncStorage version imports
every bill and ledger into SQLite **without deleting the originals**, and shows
the shop a report of what came across.

**Back up from Settings → Back up my data.** It writes one JSON file and opens
the share sheet, so it can go to WhatsApp. Restore is additive — `INSERT OR
IGNORE` inside one transaction — so restoring the wrong file can never overwrite
a day's billing.

---

## Installing over the shop's existing app

Same package name and same signing key means an **update**: `/data/data/com.billing/`
is preserved and the import runs on first launch.

⚠️ **If Android refuses the install with a signature mismatch, do not uninstall.**
The failed install is harmless; uninstalling wipes everything.

---

## Notes for contributors

`CLAUDE.md` is the working log — every decision, every bug and its cause, and the
traps that cost a build to find. Read it before changing anything.
`ARCHITECTURE_AUDIT.md` holds the original audit and the target architecture.
