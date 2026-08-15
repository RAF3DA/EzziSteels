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
import { getCustomer, searchCustomersByPrefix } from '../../core/repositories/customerRepo';
import type { Customer } from '../../core/models/types';
import { normalizeCustomerName } from '../../core/models/customerName';

import { DELIVERY_LOCATIONS, typesForMode } from '../../core/config/rates';
import { matchLocations, mergeLocations } from '../../core/services/deliveryLocations';
import { listUsedLocations } from '../../core/repositories/billRepo';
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

/**
 * A mobile number the shop could actually message.
 *
 * Ten digits, optionally with a +91 or 0 in front, and any spaces or dashes the
 * shop types are ignored rather than rejected — a number copied off a card
 * arrives as "98765 43210" more often than not.
 */
function normalizePhone(text: string): string | null {
  const digits = text.replace(/[^\d]/g, '');
  const local = digits.startsWith('91') && digits.length === 12 ? digits.slice(2) : digits.replace(/^0/, '');
  return /^[6-9]\d{9}$/.test(local) ? local : null;
}

/** How many places to offer at once. See `locationMatches`. */
const LOCATION_SUGGESTIONS = 6;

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
        loadBill(bill, customer?.name ?? '', customer?.phone ?? '');
        // Picking a customer is what normally fills these; loading a saved bill
        // has already decided both, so the pickers must not re-open behind it.
        setPickedCustomerId(customer?.id ?? null);
        setSuggestions([]);
        setLocationPicked(true);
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
  /** Existing customers matching what has been typed into the name field. */
  const [suggestions, setSuggestions] = useState<Customer[]>([]);
  /** Set when a suggestion was tapped, so the list does not reappear over it. */
  const [pickedCustomerId, setPickedCustomerId] = useState<string | null>(null);
  /** The same, for the delivery location list. */
  const [locationPicked, setLocationPicked] = useState(true);
  /**
   * The curated list plus every place already written on a bill.
   *
   * Loaded once per visit rather than watched: a place becomes available to the
   * NEXT bill, and re-querying on every keystroke would put a database round
   * trip inside the typing loop for a list of two dozen strings.
   */
  const [knownLocations, setKnownLocations] = useState<string[]>(() => [...DELIVERY_LOCATIONS]);
  // Kept as text so a half-typed "12." survives; the draft holds the parsed value.
  const [freightText, setFreightText] = useState('');
  const [oldBalanceText, setOldBalanceText] = useState('');
  const [askSaveAfterPrint, setAskSaveAfterPrint] = useState(false);
  const [saved, setSaved] = useState<{ name: string; amount: Paise; edited: boolean } | null>(null);
  const [busy, setBusy] = useState<null | 'save' | 'print' | 'share'>(null);

  /**
   * Rebuild the offered places from the curated list plus the bills on file.
   *
   * Never throws: a failure here costs a suggestion, and the curated list is
   * still in state, so the field carries on working exactly as it did before
   * this feature existed.
   */
  const refreshLocations = useCallback(async () => {
    try {
      const used = await listUsedLocations();
      setKnownLocations(mergeLocations(DELIVERY_LOCATIONS, used));
    } catch (err) {
      console.warn('[billing] could not load used locations:', err);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshLocations();
    }, [refreshLocations]),
  );

  /**
   * Look up existing customers as the name is typed.
   *
   * The point is not convenience, it is identity: the shop typing "Vijay" when
   * "Vijay Kumar" already exists is how one account becomes two, and once it has
   * their bills and payments are split across both. Offering the existing name
   * at the moment of typing is the cheapest possible fix, and it is why the
   * suggestion row shows the balance too — recognising a customer by what they
   * owe is often faster than by spelling.
   */
  const { customerName, setCustomerName, setPhone } = draft;
  React.useEffect(() => {
    const typed = customerName.trim();
    // Nothing to offer once the typed name IS one of the existing customers,
    // which is exactly what happens the moment a suggestion is tapped.
    if (typed.length < 1 || pickedCustomerId !== null) {
      setSuggestions([]);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const found = await searchCustomersByPrefix(typed);
        if (cancelled) return;
        // Drop an exact hit: it is the name already in the box, so offering it
        // would be a row that does nothing.
        const exact = normalizeCustomerName(typed);
        setSuggestions(found.filter(c => c.normalizedName !== exact));
      } catch (err) {
        console.warn('[billing] customer lookup failed:', err);
      }
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [customerName, pickedCustomerId]);

  /** Typing again after picking re-opens the suggestions. */
  const handleNameChange = useCallback(
    (text: string) => {
      setPickedCustomerId(null);
      setCustomerName(text);
    },
    [setCustomerName],
  );

  /** Take an existing customer, and their number with them. */
  const handlePickCustomer = useCallback(
    (customer: Customer) => {
      setCustomerName(customer.name);
      // Only fills a BLANK box. If the shop has already typed a number on this
      // bill it is presumably the one they want, and a stored number silently
      // replacing it would be the app overruling them.
      setPhone(current => (current.trim() === '' ? customer.phone ?? '' : current));
      setPickedCustomerId(customer.id);
      setSuggestions([]);
      feedback.itemAdded();
    },
    [setCustomerName, setPhone],
  );

  const bharisRef = useRef<TextInput>(null);
  const weightRef = useRef<TextInput>(null);
  const rateRef = useRef<TextInput>(null);

  const types = useMemo(() => typesForMode(draft.mode), [draft.mode]);

  /**
   * Places matching what has been typed, offered under the field.
   *
   * Same shape as the customer-name box on purpose: a row of chips took a band
   * of screen whether or not a delivery was involved, and it could only ever
   * offer the five places on the list. Typing filters, and anything typed is
   * still accepted — bills written before the list existed carry "Moira",
   * "Chandrakona", "Ghatal", and those places are real.
   *
   * A CONTAINS match here, unlike customer names: the list is five entries
   * long, so there is nothing to bury, and "mhow" should find "Naya Mhow".
   */
  const locationMatches = useMemo(() => {
    // Nothing until a letter is typed, and nothing once a place has been picked.
    // Offering the whole list the moment the field is focused put a slab of
    // village names between Freight and the bill total on every bill, including
    // the counter sales that have no delivery at all.
    if (locationPicked) return [];
    return matchLocations(knownLocations, draft.location, LOCATION_SUGGESTIONS);
  }, [draft.location, locationPicked, knownLocations]);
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
    if (normalizePhone(draft.phone) === null) {
      feedback.rejected();
      Alert.alert(
        'Mobile number needed',
        'Enter the customer’s 10-digit mobile number so payment reminders can be sent on WhatsApp.',
      );
      return false;
    }
    if (draft.lines.length === 0) {
      feedback.rejected();
      Alert.alert('No items', 'Add at least one item before making a bill.');
      return false;
    }
    // No default any more, so this genuinely has to be answered. It decides
    // whether the run counts towards the truck's EMI and whether the driver is
    // paid for it — a wrong default is a wrong figure on the Vehicle screen.
    if (draft.ownVehicle === null) {
      feedback.rejected();
      Alert.alert('Own or hired?', 'Say whether this went on our own vehicle or a hired tempo.');
      return false;
    }
    return true;
  }, [draft.customerName, draft.phone, draft.lines.length, draft.ownVehicle]);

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
        // Stored in the canonical 10-digit form, so a number typed as
        // "+91 98765 43210" and the same one typed as "9876543210" are one number.
        phone: normalizePhone(draft.phone),
        billDate: isoDate(draft.date),
        mode: draft.mode,
        header: draft.header,
        lines: draft.lines,
        labourTotal: totals.labour.total,
        freight: totals.freight,
        location: draft.location,
        oldBalance: totals.oldBalance,
        // readyToIssue() has already refused a null, so this is answered by here.
        ownVehicle: draft.ownVehicle === true,
        pdfUri,
      });

      feedback.billSaved();
      // A place used on this bill is offered on the next one. Deliberately not
      // awaited — the bill is saved either way, and a failure here costs a
      // suggestion, not data.
      void refreshLocations();
      setSaved({ name: draft.customerName.trim(), amount: totals.grandTotal, edited: draft.editingBillId !== null });
    } catch (err) {
      console.warn('[billing] save failed:', err);
      feedback.rejected();
      Alert.alert('Could not save', 'The bill was not saved. Please try again.');
    } finally {
      setBusy(null);
    }
  }, [draft, invoiceData, readyToIssue, totals, refreshLocations]);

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
          onChangeText={handleNameChange}
          placeholder="Raju Kumar"
          required
          autoCapitalize="words"
          returnKeyType="next"
        />

        {/*
          Existing customers matching what has been typed.

          Sits directly under the field rather than floating over the screen: an
          overlay would cover the mobile field below it, which is the very next
          thing the shop fills in, and on a tablet there is room to simply push
          the form down for a moment.
        */}
        {suggestions.length > 0 ? (
          <Card padded={false}>
            {suggestions.map((customer, index) => (
              <React.Fragment key={customer.id}>
                {index > 0 ? <Divider inset /> : null}
                <ListRow
                  icon="account-outline"
                  title={customer.name}
                  subtitle={customer.phone === null ? 'No number on file' : customer.phone}
                  onPress={() => handlePickCustomer(customer)}
                  showChevron={false}
                />
              </React.Fragment>
            ))}
          </Card>
        ) : null}

        {/*
          Required, because it is what the reminder is sent to. A bill for a
          customer the shop cannot message is a debt they can only chase in
          person — which is the problem this app exists to reduce.

          Kept on the CUSTOMER rather than the bill: it is how you reach them
          about any of their bills, and every later bill prefills from it.
        */}
        <TextField
          label="Mobile number"
          value={draft.phone}
          onChangeText={draft.setPhone}
          placeholder="98765 43210"
          required
          keyboardType="phone-pad"
          returnKeyType="next"
          error={
            draft.phone.trim() !== '' && normalizePhone(draft.phone) === null
              ? 'Needs to be a 10-digit mobile number.'
              : undefined
          }
          helper="Used for WhatsApp payment reminders."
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
        {/*
          The "Bill under" picker (Moira TMT / Z&H Steels / Quotations) is gone at
          the shop's request — everything is issued under Quotation now. It was
          three taps' worth of screen asking a question whose answer never
          changed, and a wrong pick put the wrong business's name on an invoice.

          Bills SAVED under one of the other two keep it, and reprint under it —
          see DEFAULT_BILL_HEADER in config/rates.ts.
        */}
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

          {/*
            Two buttons, not one toggle, and nothing selected to begin with.

            A toggle always shows an answer, so an unanswered question and an
            answer of "Own" looked identical — and this one decides whether the
            run counts towards the truck's EMI and whether the driver is paid for
            it. Two buttons can both be unselected, which is the only honest way
            to show a question nobody has answered yet.
          */}
          <View style={styles.toggleRow}>
            <View style={styles.flex}>
              <AppText variant="bodyStrong">
                Vehicle <AppText variant="bodyStrong" tone="danger">*</AppText>
              </AppText>
              <AppText variant="caption" tone={draft.ownVehicle === null ? 'danger' : 'muted'}>
                {draft.ownVehicle === null
                  ? 'Choose one to save this bill'
                  : draft.ownVehicle
                  ? 'Counts towards the truck EMI'
                  : 'Hired tempo — excluded'}
              </AppText>
            </View>
            <View style={styles.choiceRow}>
              <Button
                label="Own"
                icon="truck-outline"
                variant={draft.ownVehicle === true ? 'primary' : 'secondary'}
                size="medium"
                fullWidth={false}
                onPress={() => {
                  feedback.vehicleToggled(true);
                  draft.setOwnVehicle(true);
                }}
              />
              <Button
                label="Hired"
                icon="truck-fast-outline"
                variant={draft.ownVehicle === false ? 'primary' : 'secondary'}
                size="medium"
                fullWidth={false}
                onPress={() => {
                  feedback.vehicleToggled(false);
                  draft.setOwnVehicle(false);
                }}
              />
            </View>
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
        {/*
          A suggested list, not free text — but the list GROWS.

          Typed unaided this became "Mhow", "mhow" and "MHOW": three destinations
          on the Vehicle screen for three trips to one place, the same argument
          that made customers a table rather than a name string. So the curated
          DELIVERY_LOCATIONS spelling always wins a collision.

          But the curated list alone meant a village the shop had started
          covering had to be retyped in full on every bill until someone shipped
          a new APK. Anything typed and saved joins the list for the next bill —
          see `mergeLocations`. Using a place is what remembers it.

          Still optional: most counter sales are carried away by the customer.
        */}
        <TextField
          label="Delivery location · जगह"
          value={draft.location}
          onChangeText={text => {
            setLocationPicked(false);
            draft.setLocation(text);
          }}
          placeholder="Start typing a place"
          autoCapitalize="words"
          helper="Optional — leave blank for a counter sale."
        />
        {locationMatches.length > 0 ? (
          <Card padded={false}>
            {locationMatches.map((place, index) => (
              <React.Fragment key={place}>
                {index > 0 ? <Divider inset /> : null}
                <ListRow
                  icon="map-marker-outline"
                  title={place}
                  onPress={() => {
                    draft.setLocation(place);
                    setLocationPicked(true);
                    feedback.itemAdded();
                  }}
                  showChevron={false}
                />
              </React.Fragment>
            ))}
          </Card>
        ) : null}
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
              setLocationPicked(true);
              setPickedCustomerId(null);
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
          setLocationPicked(true);
          setPickedCustomerId(null);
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
  choiceRow: { flexDirection: 'row', gap: spacing.sm },
  amountButtons: { flexDirection: 'row', gap: spacing.sm },
  weightRow: { marginTop: spacing.sm },
  hint: { marginTop: spacing.xs },
  issueRow: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.base },
  totalHeader: { paddingBottom: spacing.xs },
});
