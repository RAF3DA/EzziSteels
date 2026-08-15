// src/features/customers/LedgerScreen.tsx
//
// One customer's account: what they were billed, what they have paid, what is
// left. This is the screen the ledger-key bug lived in — payments recorded from
// History went to `ledger-raju kumar` while this screen read `ledger-Raju Kumar`,
// so customers appeared to still owe money they had already paid. Payments are
// now rows keyed by customer id; there is no key left to get wrong.
//
// Balances come from SQL aggregates in customerRepo, not from reducing over every
// bill in JS on each render.

import React, { useCallback, useMemo, useState } from 'react';
import { Alert, FlatList, Linking, StyleSheet, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';

import { formatMoney, ZERO, type Paise } from '../../core/models/money';
import type { Bill, CustomerBalance, Payment } from '../../core/models/types';
import { deleteBill, listBillsForCustomer } from '../../core/repositories/billRepo';
import { findCustomerByName, getCustomerBalance } from '../../core/repositories/customerRepo';
import { deletePayment, listPayments, recordPayment } from '../../core/repositories/paymentRepo';
import { feedback } from '../../core/services/feedback';
import { settleBills } from '../../core/services/settlement';
import { generatePdfFromHtml, printInvoice, shareText } from '../../core/services/invoice';
import { followUpMessage, renderStatementHtml, type StatementRow } from '../../core/services/statement';
import {
  AmountSheet,
  AppBar,
  AppText,
  Badge,
  Button,
  Card,
  ConfirmSheet,
  Divider,
  EmptyState,
  ListRow,
  MoneyText,
  Screen,
  Section,
  spacing,
  StatTile,
  SwipeRow,
} from '../../design';

/** Accepts an id from the rebuilt screens, or a name from the legacy History screen. */
type LedgerParams = { customerId?: string; customerName?: string };

type Entry =
  | { kind: 'bill'; id: string; date: string; bill: Bill }
  | { kind: 'payment'; id: string; date: string; payment: Payment };

function displayDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return d && m && y ? `${d}-${m}-${y}` : iso;
}

function today(): string {
  const now = new Date();
  return displayDate(
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
  );
}

export default function LedgerScreen() {
  const route = useRoute<RouteProp<Record<string, LedgerParams>, string>>();
  const navigation = useNavigation<{ goBack: () => void }>();
  const params = route.params ?? {};

  const [balance, setBalance] = useState<CustomerBalance | null>(null);
  const [bills, setBills] = useState<Bill[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [paymentSheet, setPaymentSheet] = useState(false);
  const [settleBill, setSettleBill] = useState<Bill | null>(null);
  const [removing, setRemoving] = useState<Payment | null>(null);
  /** A bill swiped away on this screen, awaiting confirmation. */
  const [removingBill, setRemovingBill] = useState<Bill | null>(null);

  /**
   * Bulk selection over BOTH row kinds.
   *
   * Keys are `${kind}-${id}` — the entry key, not the row id — because a bill
   * and a payment could in principle share an id, and a selection that silently
   * paired the wrong two rows would delete the wrong money.
   */
  const [selecting, setSelecting] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<ReadonlySet<string>>(new Set());
  const [bulkPaying, setBulkPaying] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [busySelection, setBusySelection] = useState(false);

  const load = useCallback(async () => {
    try {
      // Resolve by id when we have one; fall back to the name the legacy History
      // screen still passes.
      let customerId = params.customerId ?? null;
      if (customerId === null && params.customerName !== undefined) {
        customerId = (await findCustomerByName(params.customerName))?.id ?? null;
      }
      if (customerId === null) {
        setLoading(false);
        return;
      }

      const [nextBalance, nextBills, nextPayments] = await Promise.all([
        getCustomerBalance(customerId),
        listBillsForCustomer(customerId),
        listPayments(customerId),
      ]);

      setBalance(nextBalance);
      setBills(nextBills);
      setPayments(nextPayments);
    } catch (err) {
      console.warn('[ledger] load failed:', err);
    } finally {
      setLoading(false);
    }
  }, [params.customerId, params.customerName]);

  React.useEffect(() => {
    load();
  }, [load]);

  /** Bills and payments on one timeline, newest first — how a statement reads. */
  const entries = useMemo<Entry[]>(() => {
    const merged: Entry[] = [
      ...bills.map(bill => ({ kind: 'bill' as const, id: bill.id, date: bill.billDate, bill })),
      ...payments.map(payment => ({
        kind: 'payment' as const,
        id: payment.id,
        date: payment.paidOn,
        payment,
      })),
    ];
    return merged.sort((a, b) => b.date.localeCompare(a.date));
  }, [bills, payments]);

  const handleRecordPayment = useCallback(
    async (amount: Paise) => {
      setPaymentSheet(false);
      if (balance === null || amount <= 0) return;

      try {
        await recordPayment({ customerId: balance.customer.id, amount, direction: 'received' });
        feedback.paymentRecorded();
        await load();
      } catch (err) {
        console.warn('[ledger] record payment failed:', err);
        feedback.rejected();
        Alert.alert('Could not record', 'The payment was not saved. Please try again.');
      }
    },
    [balance, load],
  );

  const handleSettleBill = useCallback(async () => {
    if (balance === null || settleBill === null) return;
    const bill = settleBill;
    setSettleBill(null);

    try {
      /*
       * 🐞 This used to record `bill.grandTotal` outright, uncapped and with no
       * billId. Two faults in one line: settling a bill the customer had already
       * part-paid pushed the account into CREDIT — money the shop owes BACK —
       * and the untagged payment meant the Bills screen could not show that
       * particular bill as paid. The Bills screen had always capped and tagged;
       * these two screens had simply drifted. Both now go through `settleBills`,
       * which is the one place the rule lives.
       */
      const result = await settleBills([
        {
          id: bill.id,
          customerId: balance.customer.id,
          customerName: balance.customer.name,
          grandTotal: bill.grandTotal,
          billDate: bill.billDate,
        },
      ]);

      if (result.settled.length === 0) {
        feedback.rejected();
        Alert.alert(
          'Already settled',
          `${balance.customer.name} does not owe anything, so there is nothing to record.`,
        );
        return;
      }

      feedback.paymentRecorded();
      await load();
    } catch (err) {
      console.warn('[ledger] settle failed:', err);
      feedback.rejected();
      Alert.alert('Could not record', 'The payment was not saved. Please try again.');
    }
  }, [balance, settleBill, load]);

  const handleRemovePayment = useCallback(async () => {
    if (removing === null) return;
    const payment = removing;
    setRemoving(null);

    try {
      await deletePayment(payment.id);
      feedback.deleted();
      await load();
    } catch (err) {
      console.warn('[ledger] delete payment failed:', err);
      feedback.rejected();
      Alert.alert('Could not remove', 'Please try again.');
    }
  }, [removing, load]);

  /**
   * Delete a bill from the ledger.
   *
   * Always asks. Unlike a payment — which is one number the shop can retype —
   * a bill carries its items, its labour and its freight, and there is no undo
   * for it here. Deleting is also the only thing that makes a bill never have
   * happened: archiving hides it from balances but leaves the sale in the
   * Dashboard, which is usually what the shop actually wants.
   */
  const handleRemoveBill = useCallback(async () => {
    if (removingBill === null) return;
    const bill = removingBill;
    setRemovingBill(null);

    try {
      await deleteBill(bill.id);
      feedback.deleted();
      await load();
    } catch (err) {
      console.warn('[ledger] delete bill failed:', err);
      feedback.rejected();
      Alert.alert('Could not remove', 'The bill was not deleted. Please try again.');
    }
  }, [removingBill, load]);

  // ── Bulk selection ────────────────────────────────────────────────────────

  const entryKey = useCallback((entry: Entry) => `${entry.kind}-${entry.id}`, []);

  const selectedEntries = useMemo(
    () => entries.filter(entry => selectedKeys.has(`${entry.kind}-${entry.id}`)),
    [entries, selectedKeys],
  );

  const selectedBills = useMemo(
    () => selectedEntries.filter((e): e is Extract<Entry, { kind: 'bill' }> => e.kind === 'bill'),
    [selectedEntries],
  );
  const selectedPayments = useMemo(
    () => selectedEntries.filter((e): e is Extract<Entry, { kind: 'payment' }> => e.kind === 'payment'),
    [selectedEntries],
  );

  /** Only bills can be paid, so the Pay button is worth what the BILLS come to. */
  const selectedBillTotal = useMemo(
    () => selectedBills.reduce<number>((sum, e) => sum + e.bill.grandTotal, 0) as Paise,
    [selectedBills],
  );

  const toggleSelected = useCallback((key: string) => {
    setSelectedKeys(current => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const beginSelection = useCallback((key: string) => {
    setSelecting(true);
    setSelectedKeys(new Set([key]));
    feedback.itemAdded();
  }, []);

  const endSelection = useCallback(() => {
    setSelecting(false);
    setSelectedKeys(new Set());
  }, []);

  const toggleSelectAll = useCallback(() => {
    setSelectedKeys(current =>
      current.size === entries.length
        ? new Set()
        : new Set(entries.map(entry => `${entry.kind}-${entry.id}`)),
    );
  }, [entries]);

  /** Pay every selected BILL, through the same capped, sequential rule. */
  const confirmBulkPay = useCallback(async () => {
    const chosen = selectedBills;
    setBulkPaying(false);
    if (chosen.length === 0 || balance === null) return;

    setBusySelection(true);
    try {
      const result = await settleBills(
        chosen.map(e => ({
          id: e.bill.id,
          customerId: balance.customer.id,
          customerName: balance.customer.name,
          grandTotal: e.bill.grandTotal,
          billDate: e.bill.billDate,
        })),
      );

      if (result.settled.length === 0) {
        feedback.rejected();
        Alert.alert(
          'Nothing to record',
          `${balance.customer.name} does not owe anything, so no payment was recorded.`,
        );
        return;
      }

      feedback.paymentRecorded();
      endSelection();
      await load();

      // Said plainly. Ticking two bills worth ₹1,00,300 against an account that
      // owes ₹29,100 records ₹29,100 — correct, but the gap between the button
      // and the result has to be explained or it reads as money going missing.
      if (result.alreadySettled.length > 0) {
        Alert.alert(
          'Account cleared',
          `${formatMoney(result.total)} recorded. That settles the account, so ` +
            `${result.alreadySettled.length} of the bill${result.alreadySettled.length === 1 ? '' : 's'} ` +
            'you picked needed nothing recorded against them.',
        );
      }
    } catch (err) {
      console.warn('[ledger] bulk pay failed:', err);
      feedback.rejected();
      Alert.alert('Could not record', 'Please try again.');
    } finally {
      setBusySelection(false);
    }
  }, [selectedBills, balance, load, endSelection]);

  /**
   * Delete every selected row, bills and payments alike.
   *
   * Payments go first. Deleting a bill changes what the account owes, and doing
   * the payments afterwards would mean each one is removed against a balance
   * that has already moved — the figures the shop sees mid-operation would be
   * transient nonsense. Neither order is wrong for the FINAL balance, since
   * nothing here is capped, but one of them is easier to reason about.
   */
  const confirmBulkDelete = useCallback(async () => {
    const payments = selectedPayments;
    const bills = selectedBills;
    setBulkDeleting(false);
    if (payments.length === 0 && bills.length === 0) return;

    setBusySelection(true);
    try {
      for (const entry of payments) await deletePayment(entry.payment.id);
      for (const entry of bills) await deleteBill(entry.bill.id);
      feedback.deleted();
      endSelection();
      await load();
    } catch (err) {
      console.warn('[ledger] bulk delete failed:', err);
      feedback.rejected();
      Alert.alert('Could not delete', 'Some rows may not have been removed. Please try again.');
      await load();
    } finally {
      setBusySelection(false);
    }
  }, [selectedPayments, selectedBills, load, endSelection]);

  const buildStatement = useCallback(() => {
    if (balance === null) return null;

    const rows: StatementRow[] = entries
      .slice()
      .reverse() // oldest first, so the statement reads down the page
      .map(entry =>
        entry.kind === 'bill'
          ? {
              date: displayDate(entry.date),
              kind: 'bill' as const,
              label: `Bill · ${entry.bill.mode.toUpperCase()}`,
              amount: entry.bill.grandTotal,
            }
          : {
              date: displayDate(entry.date),
              kind: 'payment' as const,
              label: entry.payment.direction === 'received' ? 'Payment received' : 'Paid out',
              amount: entry.payment.amount,
            },
      );

    return {
      customerName: balance.customer.name,
      printedOn: today(),
      rows,
      billed: balance.billed,
      received: balance.received,
      due: balance.due,
    };
  }, [balance, entries]);

  const handlePrint = useCallback(async () => {
    const statement = buildStatement();
    if (statement === null) return;

    setBusy(true);
    try {
      // Same pipeline as the invoice; only the HTML differs.
      // No extension — the PDF library appends `.pdf` itself.
      const path = await generatePdfFromHtml(
        renderStatementHtml(statement),
        `Statement_${statement.customerName.replace(/\s+/g, '_')}_${Date.now()}`,
      );
      await printInvoice(path);
    } catch (err) {
      console.warn('[ledger] print failed:', err);
      Alert.alert('Could not print', 'The statement could not be printed.');
    } finally {
      setBusy(false);
    }
  }, [buildStatement]);

  const handleShare = useCallback(async () => {
    if (balance === null) return;
    const message = followUpMessage(
      balance.customer.name,
      balance.due,
      balance.lastBillDate === null ? null : displayDate(balance.lastBillDate),
    );

    /*
     * Straight to THIS customer's WhatsApp chat when the shop has their number.
     *
     * The share sheet works, but it drops the shopkeeper into a contact picker
     * to find a name they have already selected once on this screen — and
     * picking the wrong Raju sends one customer another customer's balance.
     * The number is the whole reason the billing screen now insists on one.
     *
     * `91` because every number here is Indian and stored as ten digits; the
     * wa.me form is the documented one and works whether WhatsApp or WhatsApp
     * Business is installed. Falls back to the share sheet when there is no
     * number on file — bills written before this existed have none.
     */
    const phone = balance.customer.phone;
    if (phone !== null && phone.trim() !== '') {
      const url = `https://wa.me/91${phone.trim()}?text=${encodeURIComponent(message)}`;
      try {
        await Linking.openURL(url);
        return;
      } catch (err) {
        // No WhatsApp installed, or it refused the link. The sheet still works.
        console.warn('[ledger] could not open WhatsApp, falling back to share:', err);
      }
    }

    try {
      await shareText(message);
    } catch (err) {
      // A cancelled share sheet rejects too — nothing to report to the user.
      console.warn('[ledger] share failed:', err);
    }
  }, [balance]);

  if (loading) {
    return (
      <Screen>
        <AppBar title="Ledger" onBack={navigation.goBack} />
      </Screen>
    );
  }

  if (balance === null) {
    return (
      <Screen>
        <AppBar title="Ledger" onBack={navigation.goBack} />
        <EmptyState
          icon="account-question-outline"
          title="Customer not found"
          message="This customer has no record in the new data store yet."
        />
      </Screen>
    );
  }

  const settled = balance.due <= 0;

  return (
    <Screen
      padded={false}
      footer={
        <Button
          label="Record payment"
          icon="cash-plus"
          onPress={() => setPaymentSheet(true)}
          disabled={busy}
        />
      }>
      <View style={styles.header}>
        <AppBar
          title={balance.customer.name}
          subtitle={`${balance.billCount} bill${balance.billCount === 1 ? '' : 's'}${
            balance.lastBillDate === null ? '' : ` · last ${displayDate(balance.lastBillDate)}`
          }`}
          onBack={navigation.goBack}
        />

        {/* The number that matters, above its label — the reference's stack. */}
        <View style={styles.dueBlock}>
          {/* Counts up, and counts DOWN after a payment is recorded — which is
              the one moment on this screen where the shop most wants to see the
              figure move rather than just be told it did. */}
          <MoneyText
            value={settled ? ZERO : balance.due}
            size="display"
            tone={settled ? 'paid' : 'due'}
            animate
          />
          <View style={styles.dueLabelRow}>
            <AppText variant="label" tone="muted">
              {settled ? 'Nothing outstanding' : 'Balance due'}
            </AppText>
            {settled ? <Badge label="Settled" tone="paid" icon="check" /> : null}
          </View>
        </View>

        <View style={styles.tiles}>
          <StatTile label="Billed" value={balance.billed} icon="file-document-outline" />
          <StatTile label="Received" value={balance.received} icon="check-circle-outline" tone="paid" />
        </View>

        <View style={styles.actions}>
          <Button
            label="Print statement"
            icon="printer"
            variant="secondary"
            onPress={handlePrint}
            loading={busy}
            style={styles.flex}
          />
          <Button
            label="Remind"
            icon="whatsapp"
            variant="success"
            onPress={handleShare}
            disabled={settled}
            style={styles.flex}
          />
        </View>
      </View>

      <FlatList
        data={entries}
        keyExtractor={entry => `${entry.kind}-${entry.id}`}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <Section title="Bills & payments" style={styles.listHeader}>
            {selecting ? (
              <View style={styles.selectBar}>
                <Button
                  label={
                    selectedKeys.size === entries.length && entries.length > 0
                      ? 'Select none'
                      : 'Select all'
                  }
                  icon="checkbox-multiple-marked-outline"
                  variant="secondary"
                  size="medium"
                  fullWidth={false}
                  disabled={busySelection || entries.length === 0}
                  onPress={toggleSelectAll}
                />
                {/* Only bills can be paid, so this hides rather than sits
                    disabled when the selection is payments alone — a control
                    that can never apply to what is ticked is just noise. */}
                {selectedBills.length > 0 ? (
                  <Button
                    label={`Pay · ${formatMoney(selectedBillTotal)}`}
                    icon="cash-check"
                    variant="success"
                    size="medium"
                    fullWidth={false}
                    disabled={busySelection}
                    onPress={() => setBulkPaying(true)}
                  />
                ) : null}
                <Button
                  label="Delete"
                  icon="delete-outline"
                  variant="secondary"
                  size="medium"
                  fullWidth={false}
                  disabled={busySelection || selectedKeys.size === 0}
                  onPress={() => setBulkDeleting(true)}
                />
                <Button
                  label="Cancel"
                  icon="close"
                  variant="secondary"
                  size="medium"
                  fullWidth={false}
                  disabled={busySelection}
                  onPress={endSelection}
                />
              </View>
            ) : (
              <View style={styles.selectBar}>
                <Button
                  label="Select"
                  icon="checkbox-multiple-outline"
                  variant="secondary"
                  size="medium"
                  fullWidth={false}
                  disabled={entries.length === 0}
                  onPress={() => setSelecting(true)}
                />
                {/* The gesture is invisible otherwise — the same reason the
                    Vehicle screen had to say so about its trips. */}
                <AppText variant="caption" tone="muted">
                  Or swipe a row left to delete it.
                </AppText>
              </View>
            )}

            {/*
              Which side is which. Without these the layout is just two ragged
              columns and the reader has to infer the rule from the colours —
              which is the problem this was meant to fix, moved rather than
              solved. Hidden when there is nothing to label.
            */}
            {entries.length > 0 ? (
              <View style={styles.columnHeadings}>
                <View style={styles.columnHeading}>
                  <AppText variant="overline" tone="muted">
                    Bills
                  </AppText>
                </View>
                <View style={styles.columnHeadingRight}>
                  <AppText variant="overline" tone="muted">
                    Payments
                  </AppText>
                </View>
              </View>
            ) : null}
          </Section>
        }
        ListEmptyComponent={
          <EmptyState
            icon="receipt"
            title="Nothing yet"
            message="Bills and payments for this customer will appear here."
          />
        }
        renderItem={({ item, index }) => (
          <View style={[styles.entryRow, index > 0 ? styles.rowSpacing : undefined]}>
            {/*
              The empty half. A payment gets a blank left column and a bill a
              blank right one, so every row is the same height on both sides and
              the two columns stay in step down the page.
            */}
            {item.kind === 'bill' ? null : <View style={styles.entrySide} />}
            <View style={styles.entrySide}>
          <Card padded={false}>
            {/*
              ⚠️ No SwipeRow while selecting — see the note on the Bills list. A
              swipe that deletes one row while five others are ticked cannot be
              read unambiguously, and both gestures want the same drag.
            */}
            {selecting ? (
              <ListRow
                icon={
                  selectedKeys.has(entryKey(item)) ? 'checkbox-marked' : 'checkbox-blank-outline'
                }
                title={displayDate(item.date)}
                titleBold
                subtitle={
                  item.kind === 'bill'
                    ? item.bill.mode.toUpperCase()
                    : item.payment.direction === 'received'
                      ? item.payment.note ?? undefined
                      : `Paid out${item.payment.note === null ? '' : ` · ${item.payment.note}`}`
                }
                amount={item.kind === 'bill' ? item.bill.grandTotal : item.payment.amount}
                amountTone={item.kind === 'bill' ? undefined : 'paid'}
                amountCaption={
                  item.kind === 'bill'
                    ? 'Billed'
                    : item.payment.direction === 'received'
                      ? 'Received'
                      : 'Out'
                }
                onPress={() => toggleSelected(entryKey(item))}
                showChevron={false}
              />
            ) : (
            /*
              Swipe left to delete, the same gesture and the same side as the
              Bills list — a shop that has learned it there should not have to
              learn something else here. Tapping still opens what it always did
              (settle the bill, or remove the payment), so nothing is
              gesture-only.
            */
            item.kind === 'bill' ? (
              <SwipeRow
                rightAction={{
                  label: 'Delete',
                  icon: 'delete-outline',
                  tone: 'danger',
                  onPress: () => setRemovingBill(item.bill),
                }}>
              {/*
                No icon, and no "Bill ·" prefix. Which column the row is in says
                both, and at half a tablet's width the space buys the date and
                the figure room to sit on one line each.
              */}
              <ListRow
                title={displayDate(item.date)}
                titleBold
                subtitle={item.bill.mode.toUpperCase()}
                amount={item.bill.grandTotal}
                amountCaption="Billed"
                showChevron={false}
                onPress={() => setSettleBill(item.bill)}
                onLongPress={() => beginSelection(entryKey(item))}
              />
              </SwipeRow>
            ) : (
              <SwipeRow
                rightAction={{
                  label: 'Delete',
                  icon: 'delete-outline',
                  tone: 'danger',
                  onPress: () => setRemoving(item.payment),
                }}>
              {/*
                The DATE leads here too, so the two columns read against each
                other down the page. Direction moves into the subtitle: "paid
                out" is rare enough that it does not deserve the headline, but
                it changes the sign of the row so it cannot be dropped.
              */}
              <ListRow
                title={displayDate(item.date)}
                titleBold
                /*
                  No fallback text for an ordinary received payment — the
                  amount's own caption already reads "Received", and saying it
                  twice on one row is noise. Only a note, or the unusual
                  direction, earns the line.
                */
                subtitle={
                  item.payment.direction === 'received'
                    ? item.payment.note ?? undefined
                    : `Paid out${item.payment.note === null ? '' : ` · ${item.payment.note}`}`
                }
                amount={item.payment.amount}
                amountTone="paid"
                amountCaption={item.payment.direction === 'received' ? 'Received' : 'Out'}
                showChevron={false}
                onPress={() => setRemoving(item.payment)}
                onLongPress={() => beginSelection(entryKey(item))}
              />
              </SwipeRow>
            )
            )}
          </Card>
            </View>
            {item.kind === 'bill' ? <View style={styles.entrySide} /> : null}
          </View>
        )}
      />

      <AmountSheet
        visible={paymentSheet}
        title="Record payment"
        hint={`${balance.customer.name} · ${settled ? 'nothing outstanding' : `${formatMoney(balance.due)} due`}`}
        initialValue={balance.due > 0 ? balance.due : ZERO}
        confirmLabel="Record"
        onConfirm={handleRecordPayment}
        onCancel={() => setPaymentSheet(false)}
      />

      <ConfirmSheet
        visible={settleBill !== null}
        title="Mark this bill as paid?"
        message={
          settleBill === null
            ? ''
            : `Records a payment of ${formatMoney(settleBill.grandTotal)} against the bill dated ${displayDate(
                settleBill.billDate,
              )}.`
        }
        confirmLabel="Record payment"
        icon="cash-check"
        onConfirm={handleSettleBill}
        onCancel={() => setSettleBill(null)}
      />

      <ConfirmSheet
        visible={bulkPaying}
        title={`Record ${selectedBills.length} bill${selectedBills.length === 1 ? '' : 's'} as paid?`}
        message={`Up to ${formatMoney(selectedBillTotal)} will be recorded as received. Each bill is capped at what is still owed, so the total recorded may be less.`}
        confirmLabel="Record payments"
        icon="cash-check"
        onConfirm={confirmBulkPay}
        onCancel={() => setBulkPaying(false)}
      />

      <ConfirmSheet
        visible={bulkDeleting}
        title={`Delete ${selectedKeys.size} row${selectedKeys.size === 1 ? '' : 's'}?`}
        message={
          `${selectedBills.length} bill${selectedBills.length === 1 ? '' : 's'} and ` +
          `${selectedPayments.length} payment${selectedPayments.length === 1 ? '' : 's'} ` +
          'will be removed permanently. Deleting a bill also removes its items and changes your ' +
          'sales figures; deleting a payment puts that money back on the balance. This cannot be undone.'
        }
        confirmLabel="Delete"
        destructive
        icon="delete-outline"
        onConfirm={confirmBulkDelete}
        onCancel={() => setBulkDeleting(false)}
      />

      <ConfirmSheet
        visible={removingBill !== null}
        title="Delete this bill?"
        message={
          removingBill === null
            ? ''
            : `The bill dated ${displayDate(removingBill.billDate)} for ${formatMoney(
                removingBill.grandTotal,
              )} will be removed permanently, along with its items. This customer's balance and your sales figures will both change. Payments already recorded are not deleted.`
        }
        confirmLabel="Delete"
        destructive
        icon="delete-outline"
        onConfirm={handleRemoveBill}
        onCancel={() => setRemovingBill(null)}
      />

      <ConfirmSheet
        visible={removing !== null}
        title="Remove this payment?"
        message={
          removing === null
            ? ''
            : `${formatMoney(removing.amount)} recorded on ${displayDate(
                removing.paidOn,
              )} will be removed and the balance will go back up. This cannot be undone.`
        }
        confirmLabel="Remove"
        destructive
        onConfirm={handleRemovePayment}
        onCancel={() => setRemoving(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  selectBar: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  header: { paddingHorizontal: spacing.base, gap: spacing.md },
  dueBlock: { gap: spacing.xs },
  dueLabelRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  tiles: { flexDirection: 'row', gap: spacing.md },
  actions: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
  list: { padding: spacing.base, paddingBottom: spacing.xxl },
  listHeader: { marginTop: 0 },
  rowSpacing: { marginTop: spacing.sm },

  /*
    Two columns, bills left and payments right.

    The shop's words were that the two "look almost similar" — and they did: the
    same card, the same shape, distinguished only by an icon and a small caption.
    On a statement you are reading down for one thing at a time ("what did I bill
    them?" or "what have they paid?"), and colour alone was doing too much work.

    ⚠️ It stays ONE chronological list rather than two independent ones. The
    sequence — billed, part paid, billed again — IS the ledger, and two lists
    scrolling separately would let a payment sit visually beside a bill it had
    nothing to do with. So the row keeps its place in time and moves sideways.
  */
  entryRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  /* Half each, so the two columns line up regardless of what is in them. */
  entrySide: { flex: 1 },
  columnHeadings: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  columnHeading: { flex: 1 },
  columnHeadingRight: { flex: 1, alignItems: 'flex-end' },
});
