// src/features/settings/ImportReport.tsx
//
// What the shop sees the first time the rebuilt app opens on their tablet.
//
// The one-time import from the old app's AsyncStorage used to report only to a
// console log, which nobody at a shop counter will ever read. So the single most
// important moment in this whole rewrite — "did my twelve years of bills come
// across?" — was invisible.
//
// This shows the counts, says plainly that the old records have NOT been deleted,
// and pushes straight to a backup. That last part matters most: until the shop has
// a backup file off the tablet, the data is exactly as fragile as it was before.

import React, { useState } from 'react';
import { Alert } from 'react-native';

import type { ImportSummary } from '../../core/db';
import type { VehicleImportSummary } from '../../core/db/migrations/003_import_vehicle';
import { createBackup } from '../../core/services/backup';
import { shareFile } from '../../core/services/invoice';
import { ResultSheet } from '../../design';

export type ImportReportProps = {
  summary: ImportSummary | null;
  vehicle: VehicleImportSummary | null;
  onDismiss: () => void;
};

function describe(summary: ImportSummary, vehicle: VehicleImportSummary | null): string {
  const parts = [
    `${summary.customers} customer${summary.customers === 1 ? '' : 's'}`,
    `${summary.bills} bill${summary.bills === 1 ? '' : 's'}`,
    `${summary.payments} payment${summary.payments === 1 ? '' : 's'}`,
  ];
  if (vehicle !== null && vehicle.expenses > 0) {
    parts.push(`${vehicle.expenses} vehicle cost${vehicle.expenses === 1 ? '' : 's'}`);
  }

  const skipped =
    summary.skipped.length === 0
      ? ''
      : `\n\n${summary.skipped.length} old record${summary.skipped.length === 1 ? '' : 's'} could not be read — ` +
        'tell whoever set this up before entering anything new.';

  return (
    `${parts.join(' · ')} came across from your old app.\n\n` +
    'Your old records have NOT been deleted — they are still on this tablet.' +
    skipped
  );
}

export function ImportReport({ summary, vehicle, onDismiss }: ImportReportProps) {
  const [busy, setBusy] = useState(false);

  if (summary === null || !summary.ran) return null;
  // Nothing came across (a fresh tablet) — no need to say anything.
  if (summary.bills === 0 && summary.customers === 0) return null;

  const backUpNow = async () => {
    setBusy(true);
    try {
      const file = await createBackup();
      await shareFile(file.filePath, 'application/json', file.fileName);
      Alert.alert(
        'Backup ready',
        `Saved as ${file.fileName}. Send it to yourself on WhatsApp so it is safe even if this tablet is lost.`,
      );
    } catch (err) {
      console.warn('[import] backup failed:', err);
      Alert.alert('Backup failed', 'You can try again any time from Settings → Back up my data.');
    } finally {
      setBusy(false);
      onDismiss();
    }
  };

  return (
    <ResultSheet
      visible
      title="Your old data is here"
      subtitle={describe(summary, vehicle)}
      icon="database-check"
      tone="success"
      actions={[
        {
          label: busy ? 'Backing up…' : 'Back up now',
          icon: 'cloud-upload-outline',
          variant: 'primary',
          onPress: backUpNow,
        },
        { label: 'Later', onPress: onDismiss },
      ]}
      onDismiss={onDismiss}
    />
  );
}
