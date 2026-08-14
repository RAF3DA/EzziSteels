// src/features/settings/SettingsScreen.tsx
//
// The rates the shop charges, editable at last.
//
// ₹20 a bhari lived as a bare `20` twice inside home.tsx's JSX; ₹17,100 and ₹50
// as `const EMI` and `const DRIVER_RATE_PER_TRIP` at the top of vehicle.tsx.
// Changing any of them meant editing source and shipping a new APK. They are rows
// in `settings` now, and every pricing function already takes rates as an argument.
//
// Changing a rate does NOT rewrite past bills. A saved bill keeps the labour it
// was billed with — the shop's invoices must not change retrospectively. New
// rates apply from the next bill, and the screen says so.

import React, { useCallback, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

import { DEFAULT_RATES, type Rates } from '../../core/config/rates';
import { APP_BUILD, APP_VERSION } from '../../core/config/version';
import { formatMoney, type Paise } from '../../core/models/money';
import { getRates, saveRates } from '../../core/repositories/settingsRepo';
import { clearGeneratedPdfs, shareFile } from '../../core/services/invoice';
import { createBackup, listBackups, restoreBackup } from '../../core/services/backup';
import {
  demoFeedback,
  feedback,
  feedbackCapabilities,
  getFeedbackPrefs,
  setFeedbackPrefs,
  type FeedbackCapabilities,
  type FeedbackPrefs,
} from '../../core/services/feedback';
import { SCHEMA_VERSION } from '../../core/db';
import {
  AmountSheet,
  AppBar,
  AppText,
  Button,
  Card,
  ConfirmSheet,
  Divider,
  ListRow,
  PickerSheet,
  Screen,
  Section,
  spacing,
  ToggleRow,
} from '../../design';

type RateKey = keyof Rates;

const RATE_META: ReadonlyArray<{ key: RateKey; label: string; detail: string; icon: string }> = [
  {
    key: 'labourPerBhari',
    label: 'Labour per bhari',
    detail: 'Charged for loading, and again when unloading is charged. TMT bars only.',
    icon: 'account-hard-hat',
  },
  {
    key: 'vehicleEmiPerMonth',
    label: 'Vehicle EMI',
    detail: 'The truck instalment the month has to cover.',
    icon: 'truck-outline',
  },
  {
    key: 'driverPerTrip',
    label: 'Driver pay per trip',
    detail: 'Deducted from freight in the vehicle tracker.',
    icon: 'card-account-details-outline',
  },
];

export default function SettingsScreen() {
  const [rates, setRates] = useState<Rates>(DEFAULT_RATES);
  const [editing, setEditing] = useState<RateKey | null>(null);
  const [resetting, setResetting] = useState(false);
  const [clearingPdfs, setClearingPdfs] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [backups, setBackups] = useState<Array<{ name: string; path: string; mtime: number }> | null>(null);
  const [prefs, setPrefs] = useState<FeedbackPrefs>(getFeedbackPrefs);
  const [capabilities, setCapabilities] = useState<FeedbackCapabilities | null>(null);

  /**
   * Write the file first, then offer to share it. If the share sheet is
   * cancelled the backup still exists on the tablet — losing it because the user
   * dismissed a dialog would defeat the point.
   */
  const handleBackup = useCallback(async () => {
    setBackingUp(true);
    try {
      const summary = await createBackup();
      const bills = summary.counts.bills ?? 0;
      const customers = summary.counts.customers ?? 0;

      await shareFile(summary.filePath, 'application/json', summary.fileName);
      feedback.backupDone();

      Alert.alert(
        'Backup ready',
        `${bills} bill${bills === 1 ? '' : 's'} and ${customers} customer${customers === 1 ? '' : 's'} ` +
          `saved as ${summary.fileName}.\n\nKeep it somewhere off this tablet — WhatsApp to yourself is fine.`,
      );
    } catch (err) {
      console.warn('[settings] backup failed:', err);
      feedback.rejected();
      Alert.alert('Backup failed', 'The data could not be written. Please try again.');
    } finally {
      setBackingUp(false);
    }
  }, []);

  const handleRestore = useCallback(async (path: string, name: string) => {
    setBackups(null);
    try {
      const summary = await restoreBackup(path);
      const added = Object.values(summary.inserted).reduce((sum, n) => sum + n, 0);

      Alert.alert(
        added === 0 ? 'Nothing to restore' : 'Restored',
        added === 0
          ? `Everything in ${name} was already on this tablet.`
          : `Added ${added} record${added === 1 ? '' : 's'} from ${name}. ` +
            `${summary.skipped} were already here and were left alone.`,
      );
    } catch (err) {
      console.warn('[settings] restore failed:', err);
      Alert.alert('Could not restore', err instanceof Error ? err.message : 'That file could not be read.');
    }
  }, []);

  const load = useCallback(async () => {
    try {
      setRates(await getRates());
      setPrefs(getFeedbackPrefs());
      setCapabilities(await feedbackCapabilities());
    } catch (err) {
      console.warn('[settings] load failed:', err);
    }
  }, []);

  /**
   * Write through, then fire the feedback that was just changed.
   *
   * Turning sound on and hearing nothing would read as a broken switch, so the
   * toggle demonstrates itself. Turning it OFF is silent, which is its own
   * correct confirmation.
   */
  const toggleFeedback = useCallback(async (next: Partial<FeedbackPrefs>) => {
    setPrefs(await setFeedbackPrefs(next));
    if (next.sound === true) demoFeedback('sound');
    if (next.vibration === true) demoFeedback('vibration');
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const commit = useCallback(
    async (next: Rates) => {
      setRates(next);
      try {
        await saveRates(next);
      } catch (err) {
        console.warn('[settings] save failed:', err);
        Alert.alert('Could not save', 'The rate was not changed. Please try again.');
        await load();
      }
    },
    [load],
  );

  const handleConfirm = useCallback(
    (value: Paise) => {
      const key = editing;
      setEditing(null);
      if (key === null) return;
      commit({ ...rates, [key]: value });
    },
    [editing, rates, commit],
  );

  const meta = RATE_META.find(item => item.key === editing) ?? null;

  return (
    <Screen scroll>
      <AppBar title="Settings" subtitle="Rates and app details" />

      <Section title="Rates" appearIndex={0}>
        <Card padded={false}>
          {RATE_META.map((item, index) => (
            <React.Fragment key={item.key}>
              {index > 0 ? <Divider inset /> : null}
              <ListRow
                icon={item.icon}
                title={item.label}
                subtitle={item.detail}
                amount={rates[item.key]}
                showChevron
                onPress={() => setEditing(item.key)}
              />
            </React.Fragment>
          ))}
        </Card>
        <AppText variant="caption" tone="muted">
          Changing a rate affects new bills only. Bills you have already saved keep the labour they were
          billed with, so past invoices never change.
        </AppText>
      </Section>

      {/*
        Sound and vibration are separate switches rather than one "feedback"
        toggle, because they fail in different rooms. A busy shop drowns the
        sound but never the buzz; a quiet shop with a customer at the counter
        wants the buzz but not the chime.
      */}
      <Section title="Sound & vibration" appearIndex={1}>
        <Card padded={false}>
          <ToggleRow
            icon="volume-high"
            label="Sound"
            description="A short sound when a bill is saved, a payment is taken, or something is deleted."
            value={prefs.sound}
            onChange={sound => toggleFeedback({ sound })}
          />
          <Divider inset />
          <ToggleRow
            icon="vibrate"
            label="Vibration"
            value={prefs.vibration}
            onChange={vibration => toggleFeedback({ vibration })}
            description={
              capabilities !== null && !capabilities.hasVibrator
                ? 'This tablet has no vibration motor, so this switch cannot do anything.'
                : 'A brief buzz for the same moments, plus a warning buzz when something is missing.'
            }
          />
        </Card>
        {/*
          Says what this device can actually do.

          Both channels fail silently — a sound that never plays looks exactly
          like a sound that was switched off — which is how "sound and vibration
          not working" reached me with nothing to go on. The tablet can answer
          that question itself now, at the counter, without a cable.
        */}
        <AppText variant="caption" tone="muted">
          {capabilities === null
            ? 'Sounds follow the tablet’s media volume.'
            : !capabilities.moduleLoaded
            ? 'Sound and vibration are unavailable on this build — check the app version below.'
            : `Sounds follow the tablet’s media volume. ${capabilities.soundsLoaded} of ${capabilities.soundsExpected} sounds ready · ${capabilities.hasVibrator ? 'vibration supported' : 'no vibration motor'}.`}
        </AppText>
      </Section>

      {/*
        The most important section on this screen. One tablet, no cloud backup —
        without this, a lost or wiped tablet loses every bill the shop has issued.
      */}
      <Section title="Backup" appearIndex={2}>
        <Button
          label={backingUp ? 'Backing up…' : 'Back up my data'}
          icon="cloud-upload-outline"
          variant="primary"
          loading={backingUp}
          onPress={handleBackup}
        />
        <Button
          label="Restore from a backup"
          icon="history"
          variant="secondary"
          onPress={async () => {
            const found = await listBackups();
            if (found.length === 0) {
              Alert.alert(
                'No backups on this tablet',
                'Back up first, or copy a backup file into the app\'s Backups folder.',
              );
              return;
            }
            setBackups(found);
          }}
        />
        <AppText variant="caption" tone="muted">
          A backup is one file holding every bill, customer, payment and cost. Send it to yourself on
          WhatsApp so it is safe even if this tablet is lost. Restoring only ADDS what is missing — it
          never deletes or overwrites anything already here.
        </AppText>
      </Section>

      <Section title="Storage" appearIndex={3}>
        <Button
          label="Clear saved PDFs"
          icon="broom"
          variant="secondary"
          onPress={() => setClearingPdfs(true)}
        />
        <AppText variant="caption" tone="muted">
          One PDF is written each time a bill is printed or shared. Clearing them frees space and loses
          nothing — History rebuilds any invoice from the saved bill.
        </AppText>
      </Section>

      <Section title="Reset" appearIndex={4}>
        <Button
          label="Restore default rates"
          icon="restore"
          variant="secondary"
          onPress={() => setResetting(true)}
        />
        <AppText variant="caption" tone="muted">
          {`Defaults: ${formatMoney(DEFAULT_RATES.labourPerBhari)} per bhari · ` +
            `${formatMoney(DEFAULT_RATES.vehicleEmiPerMonth)} EMI · ` +
            `${formatMoney(DEFAULT_RATES.driverPerTrip)} per trip.`}
        </AppText>
      </Section>

      <Section title="About" appearIndex={5}>
        <Card padded={false}>
          {/* First, because it is the row with a job: builds reach the shop over
              WhatsApp, and if a sideload quietly fails every screen looks exactly
              like the version they already had. This is how they check. */}
          <ListRow
            icon="cellphone-check"
            title="App version"
            subtitle={`${APP_VERSION} (build ${APP_BUILD})`}
            showChevron={false}
          />
          <Divider inset />
          <ListRow icon="database-outline" title="Data" subtitle={`Local SQLite · schema v${SCHEMA_VERSION}`} showChevron={false} />
          <Divider inset />
          <ListRow
            icon="shield-check-outline"
            title="Privacy"
            subtitle="Everything stays on this tablet. Nothing is uploaded."
            showChevron={false}
          />
        </Card>
      </Section>

      <View style={styles.footerSpace} />

      <AmountSheet
        visible={editing !== null}
        title={meta?.label ?? ''}
        hint={meta?.detail}
        initialValue={editing === null ? undefined : rates[editing]}
        confirmLabel="Save rate"
        onConfirm={handleConfirm}
        onCancel={() => setEditing(null)}
      />

      <PickerSheet
        visible={backups !== null}
        title="Restore from a backup"
        message="Only missing records are added. Nothing already on this tablet is changed."
        options={(backups ?? []).map(file => ({
          id: file.path,
          title: file.name,
          subtitle: file.mtime === 0 ? undefined : new Date(file.mtime).toLocaleString(),
        }))}
        emptyMessage="No backups found on this tablet."
        onSelect={option => handleRestore(option.id, option.title)}
        onCancel={() => setBackups(null)}
      />

      <ConfirmSheet
        visible={clearingPdfs}
        title="Clear saved PDFs?"
        message="Deletes the invoice files this app has generated. Your bills, customers and payments are not touched, and any invoice can be printed again from History."
        confirmLabel="Clear"
        icon="broom"
        onConfirm={async () => {
          setClearingPdfs(false);
          const removed = await clearGeneratedPdfs();
          Alert.alert('Cleared', removed === 0 ? 'There were no saved PDFs.' : `${removed} file(s) removed.`);
        }}
        onCancel={() => setClearingPdfs(false)}
      />

      <ConfirmSheet
        visible={resetting}
        title="Restore default rates?"
        message="Labour, EMI and driver pay go back to the values the app shipped with. Saved bills are not affected."
        confirmLabel="Restore"
        icon="restore"
        onConfirm={() => {
          setResetting(false);
          commit(DEFAULT_RATES);
        }}
        onCancel={() => setResetting(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  footerSpace: { height: spacing.xl },
});
