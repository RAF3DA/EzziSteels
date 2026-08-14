// TMTBillingApp.tsx

import React from 'react';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Provider as PaperProvider } from 'react-native-paper';
import 'react-native-gesture-handler';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import LedgerScreen from './src/features/customers/LedgerScreen';
import BillsScreen from './src/features/bills/BillsScreen';
import CustomersTabScreen from './src/features/customers/CustomersTabScreen';
import VehicleScreen from './src/features/vehicle/VehicleScreen';
import SettingsScreen from './src/features/settings/SettingsScreen';
import { MoreMenu, MORE_ITEMS } from './src/features/more/MoreMenu';
import { moreMenu, useMoreMenu } from './src/features/more/moreMenu';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import BillingScreen from './src/features/billing/BillingScreen';
import { useBillingAction } from './src/features/billing/billingAction';
import ReportsScreen from './src/features/reports/ReportsScreen';
import { repairLedgerKeys } from './src/core/storage/ledgerKey';
import { initDatabase, type ImportSummary } from './src/core/db';
import type { VehicleImportSummary } from './src/core/db/migrations/003_import_vehicle';
import { ImportReport } from './src/features/settings/ImportReport';
import { LaunchScreen } from './src/features/launch/LaunchScreen';
import { clearWarm, prefetch } from './src/features/launch/prefetch';
import { countBills } from './src/core/repositories/billRepo';
import { totalDue } from './src/core/repositories/customerRepo';
import { formatMoney } from './src/core/models/money';
import { loadFeedbackPrefs } from './src/core/services/feedback';
import { paperTheme, navigationTheme, AppTabBar, type TabBarConfig } from './src/design';

// The floating More menu is rendered ABOVE the navigator, so it has no
// navigation prop of its own. A container ref is how it switches tab.
const navigationRef = createNavigationContainerRef();

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

/**
 * The four slots drawn in the bar, and which one is raised.
 *
 * Dashboard first because it answers "how is the shop doing"; New bill in the
 * middle because it is what the tablet is FOR and the middle is where a thumb
 * rests.
 *
 * Vehicle and Settings are REGISTERED TABS that are deliberately absent from
 * this map, so the bar does not draw them. They are reached through the More
 * button, which floats a menu over the current screen rather than navigating to
 * a screen of its own — there is nothing to put on a "More" page that the two
 * floating options do not already say.
 */
const TAB_CONFIG: TabBarConfig = {
  Dashboard: { icon: 'view-dashboard-outline', label: 'Dashboard' },
  Bills: { icon: 'receipt', label: 'Bills' },
  NewBill: { icon: 'plus', label: 'New Bill', raised: true },
  Customers: { icon: 'account-group-outline', label: 'Customers' },
};

/**
 * A real component, not an inline arrow, because it uses a hook.
 *
 * The More button's dots become an X while the floating menu is open, and the
 * only way the bar can know that is to subscribe: the menu is rendered above the
 * navigator, and the bar is inside it.
 */
function BillingTabBar(props: BottomTabBarProps) {
  const { open } = useMoreMenu();
  const current = props.state.routes[props.state.index]?.name;
  // Present only while the billing screen is focused: there it turns the raised
  // + into Save, which is the action that screen exists to perform.
  const billingAction = useBillingAction();

  return (
    <AppTabBar
      {...props}
      config={TAB_CONFIG}
      onHeightChange={moreMenu.setBarHeight}
      raisedOverride={billingAction ?? undefined}
      trailing={{
        icon: 'dots-horizontal',
        openIcon: 'close',
        label: 'More',
        open,
        // Lit while one of the screens it leads to is showing, so the bar always
        // says where you are.
        active: MORE_ITEMS.some(item => item.route === current),
        onPress: moreMenu.toggle,
      }}
    />
  );
}

function Tabs() {
  return (
    <Tab.Navigator
      // Rebuilt screens draw their own AppBar, so the navigator's header would
      // be a second title bar.
      screenOptions={{ headerShown: false }}
      tabBar={props => <BillingTabBar {...props} />}>
      <Tab.Screen name="Dashboard" component={ReportsScreen} />
      <Tab.Screen name="Bills" component={BillsScreen} />
      <Tab.Screen name="NewBill" component={BillingScreen} />
      <Tab.Screen name="Customers" component={CustomersTabScreen} />
      {/* Not in TAB_CONFIG: real tabs, reached through the More button. */}
      <Tab.Screen name="Vehicle" component={VehicleScreen} />
      <Tab.Screen name="Settings" component={SettingsScreen} />
    </Tab.Navigator>
  );
}

export default function TMTBillingApp() {
  // Held so the shop is SHOWN what the one-time import brought across, rather
  // than it only reaching a console log they will never see.
  const [imported, setImported] = useState<{
    bills: ImportSummary;
    vehicle: VehicleImportSummary;
  } | null>(null);

  // Two flags, not one: `booted` is the work finishing, `splash` is the screen
  // still being on top. The launch screen decides when it leaves — it plays out
  // its entrance first, so fast startups do not flash it away mid-movement.
  const [booted, setBooted] = useState(false);
  const [splash, setSplash] = useState(true);

  // Startup, in a strict order.
  //
  // 1. repairLedgerKeys() consolidates ledgers split across differently-cased
  //    keys ('ledger-Raju Kumar' vs 'ledger-raju kumar'), which is what made
  //    recorded payments invisible on the old Ledger screen.
  // 2. initDatabase() then imports those same `ledger-*` keys into SQLite.
  //
  // These MUST NOT run concurrently. They used to sit in two separate effects,
  // so on a first launch with real data the import could read a customer's
  // ledger while the repair was still merging and deleting its duplicates —
  // double-counting or dropping payments, silently and only once, on the one
  // launch that matters. Chained, the repair always finishes first.
  //
  // Nothing here deletes AsyncStorage data; the import only ever reads it.
  useEffect(() => {
    // Startup timings, logged to logcat. Cheap (four Date.now calls), and they
    // are the only way to tell WHICH stage a slow launch is spending its time
    // in — on the shop's tablet, where no profiler is ever going to be attached.
    const startedAt = Date.now();
    let afterRepair = startedAt;
    let afterDb = startedAt;

    repairLedgerKeys()
      .then(merged => {
        if (merged > 0) {
          console.log(`[ledger] merged ${merged} duplicate ledger key(s)`);
        }
      })
      .catch(err => console.warn('[ledger] key repair failed:', err))
      .then(() => {
        afterRepair = Date.now();
        return initDatabase();
      })
      .then(({ migrationsApplied, import: summary, vehicle }) => {
        if (migrationsApplied.length > 0) {
          console.log(`[db] applied migrations: ${migrationsApplied.join(', ')}`);
        }
        if (summary.ran) {
          console.log(
            `[db] imported ${summary.customers} customers, ${summary.bills} bills, ` +
              `${summary.billItems} items, ${summary.payments} payments`,
          );
          for (const row of summary.skipped) {
            console.warn(`[db] skipped ${row.source}: ${row.reason} — ${row.raw}`);
          }
          setImported({ bills: summary, vehicle });
        } else {
          console.log('[db] ready (import already done)');
        }
        if (vehicle.ran) {
          console.log(
            `[db] imported vehicle: ${vehicle.trips} trips, ${vehicle.expenses} costs, live=${vehicle.live}`,
          );
        }
      })
      // Diagnostics while the screens are being migrated: confirms SQLite is the
      // real source of truth and not just being written to. Drop once History and
      // Reports read from it and show these numbers themselves.
      .then(async () => {
        afterDb = Date.now();
        const [bills, outstanding] = await Promise.all([countBills(), totalDue()]);
        console.log(`[db] sqlite holds ${bills} bill(s), ${formatMoney(outstanding)} outstanding`);
      })
      // Sound/vibration preferences live in the same `settings` table, so this
      // can only run once the database is open. Until it resolves the service
      // holds its defaults (both on), which is also what a fresh install wants.
      .then(() => loadFeedbackPrefs())
      // Load what the first screens will show, while the launch screen is still
      // playing. Without this the animation and the loading happened one after
      // the other: the splash left and every tab then started from a spinner.
      // Never rejects — a failed prefetch just means a screen loads as before.
      .then(() => prefetch())
      .catch(err => {
        console.warn('[db] init failed:', err);
        // Anything prefetched before the failure is not trustworthy alongside a
        // half-finished startup; let the screens ask for themselves.
        clearWarm();
      })
      // The launch screen comes down on `finally`, not on success. A failed
      // migration must not leave the shop staring at an animation forever — the
      // app behind it still works, and the error is on the console.
      .finally(() => {
        const done = Date.now();
        console.log(
          `[boot] ${done - startedAt}ms total — ledger repair ${afterRepair - startedAt}ms, ` +
            `database ${afterDb - afterRepair}ms, prefetch ${done - afterDb}ms`,
        );
        setBooted(true);
      });
  }, []);

  // The 1-second setInterval that used to live here re-parsed the entire
  // savedBills JSON array every second, forever, just to keep a count in the
  // History tab's label. The rebuilt History screen shows its own totals from a
  // SQL aggregate, so the poller is gone.

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* SafeAreaProvider at the root: React Navigation only supplies insets to
          screens inside a navigator, and the design system's <Screen> needs them
          everywhere, including modals and future screens outside the tabs. */}
      <SafeAreaProvider>
        <PaperProvider theme={paperTheme}>
          <NavigationContainer theme={navigationTheme} ref={navigationRef}>
            <Stack.Navigator screenOptions={{ headerShown: false }}>
              <Stack.Screen name="MainTabs" component={Tabs} />
              <Stack.Screen name="Ledger" component={LedgerScreen} />
            </Stack.Navigator>

            {/* Above the navigator, not inside a screen: a screen is clipped to
                the area above the tab bar, and these pills are positioned
                against the bar itself. */}
            <MoreMenu
              onSelect={route => navigationRef.navigate('MainTabs' as never, { screen: route } as never)}
            />

            {/* Over everything, including the floating tab bar, until the
                database is open. On a first launch after upgrading, the whole
                AsyncStorage import happens behind this. */}
            {splash ? (
              <LaunchScreen ready={booted} onFinished={() => setSplash(false)} />
            ) : null}

            {/* Shown once, on the first launch after upgrading from the old app. */}
            <ImportReport
              summary={imported?.bills ?? null}
              vehicle={imported?.vehicle ?? null}
              onDismiss={() => setImported(null)}
            />
          </NavigationContainer>
        </PaperProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}