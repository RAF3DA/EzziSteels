// src/features/billing/BillingScreen.tsx
//
// Rebuilt Billing screen.
//
// Same job and same rules as the old one — three modes, line items, labour,
// freight, old balance, then PDF / print / share / save — but laid out around
// what the shop actually looks at. The running total is pinned above the save
// button so it is visible while items are being entered, instead of buried in a
// "Summary" block below the fold. Modes are a labelled control rather than three
// different accent colours.
//
// Every figure comes from core/services/pricing.ts. There is no arithmetic in
// this file.

import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';

import { getBill } from '../../core/repositories/billRepo';
import { getCustomer } from '../../core/repositories/customerRepo';

import { BILL_HEADERS, typesForMode } from '../../core/config/rates';
import { formatMoney, parseMoney, type Paise } from '../../core/models/money';
import type { BillMode } from '../../core/models/types';
import { feedback } from '../../core/services/feedback';
import {
  generateInvoicePdf,
  printInvoice,
  shareInvoice,
  type InvoiceData,
} from '../../core/services/invoice';
import {
  Appear,
  AppBar,
  AppText,
  Badge,
  Button,
  Card,
  ConfirmSheet,
  Divider,
  EmptyState,
  KeyValueRow,
  ListRow,
  MoneyText,
  palette,
  radius,
  ResultSheet,
  Screen,
  Section,
  SegmentedControl,
  spacing,
  SwipeRow,
  TextField,
  UndoBar,
} from '../../design';
import { useBillDraft } from './useBillDraft';
import { saveBill } from './saveBill';
import { setBillingAction } from './billingAction';

const MODES: ReadonlyArray<{ value: BillMode; label: string; icon: string }> = [
  { value: 'tmt', label: 'TMT', icon: 'chart-timeline-variant' },
  { value: 'cement', label: 'Cement', icon: 'cube-outline' },
  { value: 'hardware', label: 'Hardware', icon: 'wrench-outline' },
];

const HEADER_SEGMENTS = BILL_HEADERS.map(header => ({ value: header, label: header }));

/** 'YYYY-MM-DD' — the format bills are stored under. Local time, never toISOString(). */
function isoDate(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** 'DD-MM-YYYY' — what the invoice and the date field show. */
function displayDate(d: Date): string {
  const day = String(d.getDate()).padStart(2, '0');
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${day}-${m}-${d.getFullYear()}`;
}

type AmountField = 'freight' | 'oldBalance' | null;

/** History passes a bill id here to edit it. */
type BillingParams = { editBillId?: string };

export default function BillingScreen() {
  const route = useRoute<RouteProp<Record<string, BillingParams | undefined>, string>>();
  const navigation = useNavigation<{ setParams: (params: BillingParams) => void }>();
  const draft = useBillDraft();
  const { loadBill } = draft;

  // Pull the bill in when History hands over an id, then clear the param so
  // coming back to the tab later starts a fresh bill rather than re-editing.
  const editBillId = route.params?.editBillId;
  React.useEffect(() => {
    if (editBillId === undefined) return;

    let cancelled = false;
    (async () => {
      try {
        const bill = await getBill(editBillId);
        if (bill === null || cancelled) return;
        const customer = await getCustomer(bill.customerId);
        loadBill(bill, customer?.name ?? '');
        // The inline fields hold their own text, so seed them from the bill too.
        setFreightText(bill.freight === 0 ? '' : String(bill.freight / 100));
        setOldBalanceText(bill.oldBalance === 0 ? '' : String(bill.oldBalance / 100));
      } catch (err) {
        console.warn('[billing] could not load bill for editing:', err);
      } finally {
        navigation.setParams({ editBillId: undefined });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [editBillId, loadBill, navigation]);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  // Kept as text so a half-typed "12." survives; the draft holds the parsed value.
  const [freightText, setFreightText] = useState('');
  const [oldBalanceText, setOldBalanceText] = useState('');
  const [askSaveAfterPrint, setAskSaveAfterPrint] = useState(false);
  const [saved, setSaved] = useState<{ name: string; amount: Paise; edited: boolean } | null>(null);
  const [busy, setBusy] = useState<null | 'save' | 'print' | 'share'>(null);

  const bharisRef = useRef<TextInput>(null);
  const weightRef = useRef<TextInput>(null);
  const rateRef = useRef<TextInput>(null);

  const types = useMemo(() => typesForMode(draft.mode), [draft.mode]);
  const { totals } = draft;

  const invoiceData = useCallback(
    (): InvoiceData => ({
      header: draft.header,
      customerName: draft.customerName.trim(),
      displayDate: displayDate(draft.date),
      lines: draft.lines,
      itemsTotal: totals.itemsTotal,
      labourLoading: totals.labour.loading,
      labourUnloading: totals.labour.unloading,
      totalBharis: totals.labour.bharis,
      freight: totals.freight,
      oldBalance: totals.oldBalance,
      grandTotal: totals.grandTotal,
      totalWeightGrams: totals.totalWeightGrams,
    }),
    [draft.header, draft.customerName, draft.date, draft.lines, totals],
  );

  /** Both the print and share paths need a bill that is actually fit to issue. */
  const readyToIssue = useCallback((): boolean => {
    if (draft.customerName.trim() === '') {
      feedback.rejected();
      Alert.alert('Customer name needed', 'Enter who this bill is for.');
      return false;
    }
    if (draft.lines.length === 0) {
      feedback.rejected();
      Alert.alert('No items', 'Add at least one item before making a bill.');
      return false;
    }
    return true;
  }, [draft.customerName, draft.lines.length]);

  const handleAddLine = useCallback(() => {
    if (draft.addLine()) {
      feedback.itemAdded();
      bharisRef.current?.focus();
    } else {
      // addLine() returning false means the line failed validation and an
      // inline message is already showing. The buzz is what reaches a hand
      // that is still on the keypad and not looking at the field.
      feedback.rejected();
    }
  }, [draft]);

  const handlePrint = useCallback(async () => {
    if (!readyToIssue()) return;
    setBusy('print');
    try {
      const path = await generateInvoicePdf(invoiceData(), 'print');
      // BEFORE the await, not after. printInvoice() resolves when the Android
      // print dialog CLOSES, so confirming there means the sound arrives once
      // the job is already over — or never, if the dialog is left open. The
      // moment worth marking is the handoff: the PDF exists and is going to the
      // printer now.
      feedback.printed();
      await printInvoice(path);

      // The old screen printed and then asked "Save Bill?" — that was the flow the
      // shop's hands knew, and replacing it with a separate Save button lost it.
      // An already-saved bill being edited is not offered again.
      if (draft.editingBillId === null) setAskSaveAfterPrint(true);
    } catch (err) {
      console.warn('[billing] print failed:', err);
      feedback.rejected();
      Alert.alert('Could not print', 'The bill could not be turned into a PDF.');
    } finally {
      setBusy(null);
    }
  }, [invoiceData, readyToIssue, draft.editingBillId]);

  const handleShare = useCallback(async () => {
    if (!readyToIssue()) return;
    setBusy('share');
    try {
      const path = await generateInvoicePdf(invoiceData(), 'share');
      // Same handoff rule as print. Android cannot reliably tell us whether the
      // bill actually reached WhatsApp, so the sound claims only what is true:
      // the bill has been handed to the share sheet.
      feedback.shared();
      await shareInvoice(path);
    } catch (err) {
      console.warn('[billing] share failed:', err);
      feedback.rejected();
      Alert.alert('Could not share', 'The bill could not be shared.');
    } finally {
      setBusy(null);
    }
  }, [invoiceData, readyToIssue]);

  const handleSave = useCallback(async () => {
    if (!readyToIssue()) return;
    setBusy('save');

    let pdfUri: string | null = null;
    try {
      // A saved bill keeps the PDF it was issued with. A failure here must not
      // stop the bill being recorded — the money matters more than the file.
      pdfUri = await generateInvoicePdf(invoiceData(), 'print');
    } catch (err) {
      console.warn('[billing] could not generate the PDF:', err);
    }

    try {
      await saveBill({
        billId: draft.editingBillId,
        customerName: draft.customerName.trim(),
        billDate: isoDate(draft.date),
        mode: draft.mode,
        header: draft.header,
        lines: draft.lines,
        labourTotal: totals.labour.total,
        freight: totals.freight,
        location: draft.location,
        oldBalance: totals.oldBalance,
        ownVehicle: draft.ownVehicle,
        pdfUri,
      });

      feedback.billSaved();
      setSaved({ name: draft.customerName.trim(), amount: totals.grandTotal, edited: draft.editingBillId !== null });
    } catch (err) {
      console.warn('[billing] save failed:', err);
      feedback.rejected();
      Alert.alert('Could not save', 'The bill was not saved. Please try again.');
    } finally {
      setBusy(null);
    }
  }, [draft, invoiceData, readyToIssue, totals]);

  /**
   * Lend Save to the raised tab-bar button while this screen is focused.
   *
   * Withdrawn on blur, so the button is a plain + again everywhere else — and on
   * unmount, or a stale handler would keep a dead draft alive.
   */
  const saveLabel = draft.editingBillId === null ? 'Save bill' : 'Update';
  useFocusEffect(
    useCallback(() => {
      setBillingAction({
        label: saveLabel,
        icon: 'content-save',
        busy: busy === 'save',
        onPress: handleSave,
      });
      return () => setBillingAction(null);
    }, [saveLabel, busy, handleSave]),
  );

  return (
    // No pinned footer any more.
    //
    // It carried a second copy of the grand total — the same figure the "Bill
    // total" section already ends on, one emphasised row above it — plus a Save
    // button sitting apart from Print and Share, which are the same kind of
    // decision. The card was a slab of chrome across the bottom of a screen that
    // is otherwise flat sections, and two grand totals on one screen invites the
    // reader to check whether they agree.
    <Screen scroll>
      <AppBar
        title={draft.editingBillId === null ? 'New bill' : 'Edit bill'}
        subtitle={`${draft.header} · ${displayDate(draft.date)}`}
        actions={[
          {
            icon: draft.editingBillId === null ? 'refresh' : 'close',
            label: draft.editingBillId === null ? 'Clear' : 'Cancel',
            onPress: () => setConfirmClear(true),
          },
        ]}
      />

      {/* ── Who and when ─────────────────────────────────────────────── */}
      <Section title="Customer">
        <TextField
          label="Customer name"
          value={draft.customerName}
          onChangeText={draft.setCustomerName}
          placeholder="Raju Kumar"
          required
          autoCapitalize="words"
          returnKeyType="next"
        />
        <TextField
          label="Date"
          value={displayDate(draft.date)}
          onChangeText={() => {}}
          editable={false}
          trailingIcon="calendar"
          trailingAccessibilityLabel="Change date"
          onTrailingPress={() => setShowDatePicker(true)}
        />
        <View style={styles.headerBlock}>
          <AppText variant="label" tone="secondary">
            Bill under
          </AppText>
          {/* One of three letterheads — a segmented control, not three buttons. */}
          <SegmentedControl
            segments={HEADER_SEGMENTS}
            value={draft.header}
            onChange={draft.setHeader}
            accessibilityLabel="Bill under"
          />
        </View>
      </Section>

      {showDatePicker ? (
        <DateTimePicker
          value={draft.date}
          mode="date"
          display="default"
          onChange={(_event, selected) => {
            setShowDatePicker(false);
            if (selected) draft.setDate(selected);
          }}
        />
      ) : null}

      {/* ── What is being sold ───────────────────────────────────────── */}
      <Section title="Items">
        <SegmentedControl
          segments={MODES}
          value={draft.mode}
          onChange={draft.setMode}
          accessibilityLabel="Billing mode"
        />

        <View>
          <AppText variant="label" tone="secondary">
            Type
          </AppText>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="always"
            contentContainerStyle={styles.typeRow}>
            {types.map(type => (
              <Button
                key={type}
                label={type}
                variant={draft.entry.type === type ? 'primary' : 'secondary'}
                size="medium"
                fullWidth={false}
                onPress={() => draft.updateEntry({ type })}
              />
            ))}
          </ScrollView>
        </View>

        <View style={styles.inputRow}>
            <TextField
              ref={bharisRef}
              label={draft.mode === 'cement' ? 'Bags' : draft.mode === 'hardware' ? 'Qty' : 'Bharis'}
              value={draft.entry.bharis}
              onChangeText={bharis => draft.updateEntry({ bharis })}
              keyboardType="number-pad"
              numeric
              returnKeyType="next"
              onSubmitEditing={() => (draft.mode === 'cement' ? rateRef : weightRef).current?.focus()}
              containerStyle={styles.flex}
            />
            {draft.mode !== 'cement' ? (
              <TextField
                ref={weightRef}
                label="Weight"
                value={draft.entry.weight}
                onChangeText={weight => draft.updateEntry({ weight })}
                keyboardType="decimal-pad"
                numeric
                suffix="kg"
                returnKeyType="next"
                onSubmitEditing={() => rateRef.current?.focus()}
                containerStyle={styles.flex}
              />
            ) : null}
            <TextField
              ref={rateRef}
              label="Rate"
              value={draft.entry.rate}
              onChangeText={rate => draft.updateEntry({ rate })}
              keyboardType="decimal-pad"
              numeric
              prefix="₹"
              returnKeyType="done"
              onSubmitEditing={handleAddLine}
              containerStyle={styles.flex}
            />
          </View>

        <Button
          label={draft.pendingAmount === null ? 'Add item' : `Add item · ${formatMoney(draft.pendingAmount)}`}
          icon="plus"
          onPress={handleAddLine}
          disabled={draft.pendingAmount === null}
        />
        {draft.pendingError !== null && draft.entry.rate !== '' ? (
          <AppText variant="caption" tone="muted">
            {draft.pendingError}
          </AppText>
        ) : null}
      </Section>

      {draft.lines.length === 0 ? (
        <EmptyState
          icon="package-variant"
          title="No items yet"
          message="Pick a type, enter the numbers, and add your first item."
        />
      ) : (
        // Card kept here on purpose: each row IS a tappable object.
        <Card padded={false}>
          {draft.lines.map((line, index) => (
            // Not staggered: these are added one at a time, so a delay would only
            // slow down the confirmation that the tap worked. The newest line
            // slides in on its own the moment it is added.
            <Appear key={`${line.type}-${index}`} from="below" distance={8}>
              {index > 0 ? <Divider /> : null}
              {/*
                Swipe left to remove — no confirm dialog. This is an unsaved draft
                line, so a confirmation was pure friction; the undo below covers
                the mistake, and re-adding is two taps anyway.
              */}
              <SwipeRow
                rightAction={{
                  label: 'Remove',
                  icon: 'close',
                  tone: 'danger',
                  onPress: () => {
                    feedback.deleted();
                    draft.removeLine(index);
                  },
                }}>
                <ListRow
                  title={line.type}
                  subtitle={[
                    line.bharis === null ? null : `${line.bharis} no.`,
                    line.weightGrams === null ? null : `${line.weightGrams / 1000} kg`,
                    line.rate === null ? null : `@ ${formatMoney(line.rate)}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  amount={line.amount}
                  showChevron={false}
                />
              </SwipeRow>
            </Appear>
          ))}
        </Card>
      )}

      {draft.lines.length > 0 ? (
        <AppText variant="caption" tone="muted" style={styles.hint}>
          Swipe an item left to remove it.
        </AppText>
      ) : null}

      {/* ── Extras ───────────────────────────────────────────────────── */}
      <Section title="Labour, freight & balance">
        <View style={styles.toggleRow}>
            <View style={styles.flex}>
              <AppText variant="bodyStrong">Unloading</AppText>
              <AppText variant="caption" tone="muted">
                {totals.labour.bharis > 0
                  ? `Charges labour twice · ${totals.labour.bharis} bharis`
                  : 'Only applies to TMT bars'}
              </AppText>
            </View>
            <Button
              label={draft.unloading ? 'Charged' : 'Not charged'}
              icon={draft.unloading ? 'check-circle' : 'circle-outline'}
              variant={draft.unloading ? 'primary' : 'secondary'}
              size="medium"
              fullWidth={false}
              onPress={() => {
                feedback.labourToggled(!draft.unloading);
                draft.setUnloading(!draft.unloading);
              }}
            />
          </View>

          <Divider />

          <View style={styles.toggleRow}>
            <View style={styles.flex}>
              <AppText variant="bodyStrong">Our vehicle</AppText>
              <AppText variant="caption" tone="muted">
                {draft.ownVehicle ? 'Counts towards the truck EMI' : 'Hired tempo — excluded'}
              </AppText>
            </View>
            <Button
              label={draft.ownVehicle ? 'Own' : 'Hired'}
              icon="truck-outline"
              variant={draft.ownVehicle ? 'primary' : 'secondary'}
              size="medium"
              fullWidth={false}
              onPress={() => {
                feedback.vehicleToggled(!draft.ownVehicle);
                draft.setOwnVehicle(!draft.ownVehicle);
              }}
            />
          </View>

          <Divider />

          {/*
            Inline fields, not sheets. These are two numbers on a bill — opening a
            full-screen keypad for each was three taps where one would do. The big
            keypad is kept for the amount sheets that earn it, like recording a
            payment against a balance.
          */}
          <View style={styles.inputRow}>
            <TextField
              label="Freight · भाड़ा"
              value={freightText}
              onChangeText={text => {
                setFreightText(text);
                draft.setFreight(parseMoney(text));
              }}
              keyboardType="decimal-pad"
              numeric
              prefix="₹"
              placeholder="0"
              containerStyle={styles.flex}
            />
            <TextField
              label="Old balance"
              value={oldBalanceText}
              onChangeText={text => {
                setOldBalanceText(text);
                draft.setOldBalance(parseMoney(text));
              }}
              keyboardType="decimal-pad"
              numeric
              prefix="₹"
              placeholder="0"
              containerStyle={styles.flex}
            />
        </View>

        {/*
          Full width rather than a third column beside the two amounts: a place
          name is words, and "Chandrakona Road" in a third of a tablet's width
          would truncate. It sits under freight because that is the charge it
          explains — this is what the freight was for.

          Optional on purpose. Most counter sales are carried away by the
          customer, and forcing a location on those would add a field to every
          bill to serve the minority that are delivered.
        */}
        <TextField
          label="Delivery location · जगह"
          value={draft.location}
          onChangeText={draft.setLocation}
          placeholder="Where the goods are going"
          autoCapitalize="words"
        />
      </Section>

      {/* ── The bill ─────────────────────────────────────────────────── */}
      {/* `sheet` — the totals genuinely read as one continuous block. */}
      <Section title="Bill total" sheet gap="xs">
        {/*
          Money first, label under it in grey — the same shape the Dashboard's
          trend card uses. This block used to end on the grand total as one more
          key/value row among five, which made the most important number on the
          screen the same size as "Freight".
        */}
        <View style={styles.totalHeader}>
          {/*
            Pulses when it changes, rather than counting up. This figure
            recalculates on every keystroke of a weight or a rate, and a count-up
            would always be chasing the last one — see usePulse.
          */}
          <MoneyText value={totals.grandTotal} size="large" pulse />
          <AppText variant="label" tone="muted">
            Grand total
            {totals.labour.bharis > 0 ? ` · ${totals.labour.bharis} bharis` : ''}
          </AppText>
        </View>
        <Divider />
        <KeyValueRow label={`Items (${draft.lines.length})`} value={totals.itemsTotal} />
        {totals.labour.bharis > 0 ? (
          <>
            <KeyValueRow label="Labour loading · मज़दूरी" value={totals.labour.loading} />
            {draft.unloading ? (
              <KeyValueRow label="Labour unloading" value={totals.labour.unloading} />
            ) : null}
          </>
        ) : null}
        <KeyValueRow label="Freight · भाड़ा" value={totals.freight} />
        <KeyValueRow label="Old balance" value={totals.oldBalance} tone="due" />
        {totals.totalWeightGrams > 0 ? (
          <View style={styles.weightRow}>
            <Badge label={`Total ${(totals.totalWeightGrams / 1000).toFixed(1)} kg`} tone="neutral" />
          </View>
        ) : null}
      </Section>

      {/* Followed the removed line rather than staying pinned to the screen. */}
      <UndoBar
        visible={draft.removed !== null}
        message={
          draft.removed === null
            ? ''
            : `Removed ${draft.removed.line.type} · ${formatMoney(draft.removed.line.amount)}`
        }
        onUndo={() => {
          feedback.undone();
          draft.undoRemove();
        }}
        onDismiss={draft.clearRemoved}
      />

      {/* Print and Share only. Save lives on the raised tab-bar button while this
          screen is open — see billingAction.ts. Three filled buttons of three
          different weights in one row made Share, the least consequential of
          them, the loudest thing on the screen. */}
      <View style={styles.issueRow}>
        <Button
          label="Print"
          icon="printer"
          variant="secondary"
          onPress={handlePrint}
          loading={busy === 'print'}
          disabled={busy !== null}
          style={styles.flex}
        />
        <Button
          label="Share"
          icon="whatsapp"
          variant="success"
          onPress={handleShare}
          loading={busy === 'share'}
          disabled={busy !== null}
          style={styles.flex}
        />
      </View>

      {/* After printing: the old flow's "Save Bill?" question, as a sheet. */}
      <ResultSheet
        visible={askSaveAfterPrint}
        title="Printed"
        subtitle={`${draft.customerName.trim()} · save this bill to History?`}
        amount={totals.grandTotal}
        icon="printer-check"
        tone="accent"
        actions={[
          {
            label: 'Save bill',
            icon: 'content-save',
            variant: 'primary',
            onPress: () => {
              setAskSaveAfterPrint(false);
              handleSave();
            },
          },
          { label: 'Not now', onPress: () => setAskSaveAfterPrint(false) },
        ]}
        onDismiss={() => setAskSaveAfterPrint(false)}
      />

      {/* After saving: the moment the app should feel like it worked. */}
      <ResultSheet
        visible={saved !== null}
        title={saved?.edited ? 'Bill updated' : 'Bill saved'}
        subtitle={saved?.name}
        amount={saved?.amount}
        icon="check"
        actions={[
          {
            label: 'New bill',
            icon: 'plus',
            variant: 'primary',
            onPress: () => {
              setSaved(null);
              draft.clearAll();
              setFreightText('');
              setOldBalanceText('');
            },
          },
          { label: 'Stay on this bill', onPress: () => setSaved(null) },
        ]}
        onDismiss={() => setSaved(null)}
      />

      <ConfirmSheet
        visible={confirmClear}
        title="Clear this bill?"
        message="The customer, items and charges on this bill will be cleared. Saved bills are not affected."
        confirmLabel="Clear"
        destructive
        onConfirm={() => {
          draft.clearAll();
          setFreightText('');
          setOldBalanceText('');
          setConfirmClear(false);
        }}
        onCancel={() => setConfirmClear(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headerBlock: { gap: spacing.xs },
  typeRow: { gap: spacing.sm, paddingVertical: spacing.xs, paddingRight: spacing.base },
  inputRow: { flexDirection: 'row', gap: spacing.sm },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  amountButtons: { flexDirection: 'row', gap: spacing.sm },
  weightRow: { marginTop: spacing.sm },
  hint: { marginTop: spacing.xs },
  issueRow: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.base },
  totalHeader: { paddingBottom: spacing.xs },
});
