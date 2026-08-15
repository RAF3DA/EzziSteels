// src/features/history/HistoryScreen.tsx
//
// Every bill the shop has issued, newest first.
//
// The old History screen tried to be three things at once: a bill list, a
// customer-balance list, and the place you fixed duplicate customer names. That
// last job is why it carried ~130 lines of Jaro-Winkler and Levenshtein matching,
// a merge dialog and a "skipped groups" store. Customers owns identity and
// balances now, so this screen is just the record of what was billed and when —
// which is what "History" should have meant all along.
//
// The toolbar of coloured buttons is gone with it: "Find Similar Names",
// "Reset Skipped" and "Migrate Data" were all maintenance for problems the
// schema no longer has.

import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, StyleSheet, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';

import { formatMoney, subtractMoney, type Paise } from '../../core/models/money';
import { feedback } from '../../core/services/feedback';
import { settleBills } from '../../core/services/settlement';
import {
  archiveBills,
  deleteBill,
  findFullyPaidBills,
  listBills,
  setBillStatus,
  type BillWithCustomer,
} from '../../core/repositories/billRepo';
import {
  deleteInvoicePdf,
  generateInvoicePdf,
  printInvoice,
  shareInvoice,
} from '../../core/services/invoice';
import { getBill } from '../../core/repositories/billRepo';
import { getCustomerBalance, listCustomerBalances } from '../../core/repositories/customerRepo';
import { deletePayment, paidPerBill, recordPayment } from '../../core/repositories/paymentRepo';
import { useDebounced } from '../../core/hooks/useDebounced';
import { takeWarm } from '../launch/prefetch';
import {
  Appear,
  Badge,
  Button,
  ConfirmSheet,
  EmptyState,
  ListRow,
  MAX_STAGGER_INDEX,
  palette,
  PickerSheet,
  spacing,
  staggerDelay,
  StatTile,
  SwipeRow,
  TextField,
  UndoBar,
  useTabBarSpace,
} from '../../design';

function displayDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return d && m && y ? `${d}-${m}-${y}` : iso;
}

/** Spells out exactly what "Archive paid" is about to do, in the right grammar. */
function archivePaidMessage(bills: readonly BillWithCustomer[]): string {
  const customers = new Set(bills.map(bill => bill.customerId)).size;
  const total = bills.reduce<number>((sum, bill) => sum + bill.grandTotal, 0) as Paise;

  const billPart = `${bills.length} bill${bills.length === 1 ? '' : 's'}`;
  const customerPart =
    customers === 1 ? '1 customer who owes nothing' : `${customers} customers who owe nothing`;

  return (
    `${billPart} from ${customerPart}, worth ${formatMoney(total)}. ` +
    'They will be hidden and their saved PDFs deleted to free space. ' +
    'Nothing is lost — you can still find them under "Show archived" and reprint them.'
  );
}

/**
 * The bill list. A VIEW, not a screen — `BillsScreen` owns the `Screen` wrapper
 * and the `AppBar`. It kept that shape after the shared Accounts tab was broken
 * back into separate Bills and Customers tabs.
 */
export function BillsView() {
  // The navigation bar floats over this list; leave room or the last bill sits
  // behind it forever.
  const tabBarSpace = useTabBarSpace();
  const navigation = useNavigation<{ navigate: (screen: string, params?: object) => void }>();

  const [bills, setBills] = useState<BillWithCustomer[]>([]);
  // Customers who owe nothing at all.
  const [settled, setSettled] = useState<ReadonlySet<string>>(new Set());
  // Money taken against a SPECIFIC bill, by bill id. See `isPaid` below for why
  // both of these exist and why neither replaces the other.
  const [paidOnBill, setPaidOnBill] = useState<ReadonlyMap<string, Paise>>(new Map());
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  // ⚠️ The QUERY uses the debounced text, the FIELD shows the raw text. Searching
  // happens in SQL here, and `load` depends on the term — so with the raw value
  // every letter of a customer's name fired its own query and rebuilt the whole
  // section list, on the same thread as the keyboard.
  const query = useDebounced(search);
  const [showArchived, setShowArchived] = useState(false);
  const [busy, setBusy] = useState(false);

  /**
   * Bulk selection.
   *
   * `selecting` is separate from "the set is non-empty" so that clearing the last
   * tick keeps the mode open — otherwise unticking your only mistake throws you
   * out of selection and you start again. Leaving is an explicit Cancel.
   */
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [bulkPaying, setBulkPaying] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const [actioning, setActioning] = useState<BillWithCustomer | null>(null);
  const [archiving, setArchiving] = useState<BillWithCustomer | null>(null);
  const [deleting, setDeleting] = useState<BillWithCustomer | null>(null);
  const [paidBills, setPaidBills] = useState<BillWithCustomer[] | null>(null);
  // The amount is worked out BEFORE the sheet opens, so the confirmation can name
  // the exact figure that is about to be recorded rather than promise "paid".
  const [paying, setPaying] = useState<{ bill: BillWithCustomer; amount: Paise; dueBefore: Paise } | null>(
    null,
  );
  // The payments the full swipe just wrote, kept only long enough to offer the
  // undo. Holding the IDs rather than re-finding the rows is what makes the undo
  // exact: it deletes THOSE payments, never merely "the most recent one".
  //
  // A LIST, because swipes come in bursts. Settling three bills in three quick
  // gestures used to leave only the last one undoable — each new bar quietly
  // replaced the previous offer while the earlier payments stayed written.
  const [undoPaid, setUndoPaid] = useState<{
    paymentIds: string[];
    amount: Paise;
    /** The bill's own total, kept only while ONE payment is on offer. */
    billTotal: Paise;
  } | null>(null);

  /**
   * Only the NEWEST load may write its results.
   *
   * Two reloads in flight can finish in either order — the queries are separate
   * round trips to the database thread. The older one landing last put a
   * pre-payment `settled` set on screen, which is exactly the symptom the shop
   * reported: swipe two bills quickly and the second row stays red although the
   * money was recorded.
   */
  const loadSeq = useRef(0);

  const load = useCallback(async () => {
    const ticket = ++loadSeq.current;
    try {
      // Only the DEFAULT view was prefetched behind the launch screen — active
      // bills, no search — so anything else asks the database. Consumed once.
      const warm = !showArchived && query === '' ? takeWarm('bills') : undefined;
      const rows = warm ?? (await listBills({ includeArchived: showArchived, search: query }));
      // Which customers owe nothing — the SAME rule "Archive paid" uses, since a
      // payment settles an ACCOUNT and not one invoice. Without this the Paid
      // swipe would leave the row looking identical and the shop would have no
      // way to see that anything happened.
      const [balances, paid] = await Promise.all([
        listCustomerBalances(),
        // What has been taken against each of THESE bills specifically.
        paidPerBill(rows.map(bill => bill.id)),
      ]);
      if (ticket !== loadSeq.current) return;

      // Set together, from the same instant. Applying the rows and the balances
      // in two steps would render a moment where one is newer than the other.
      setBills(rows);
      setSettled(new Set(balances.filter(row => row.due <= 0).map(row => row.customer.id)));
      setPaidOnBill(paid);
    } catch (err) {
      console.warn('[history] load failed:', err);
    } finally {
      if (ticket === loadSeq.current) setLoading(false);
    }
  }, [showArchived, query]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  /**
   * Is this bill settled?
   *
   * TWO ways, and both are true statements about money — a bill marked paid
   * under either is genuinely not owed:
   *
   *   1. Its OWN tagged payments cover it. This is the one the shop's hand
   *      means: you swiped this bill, so this bill went green. Before payments
   *      carried a bill id there was no way to say this, which is why settling
   *      the last of six bills appeared to pay all six at once.
   *
   *   2. The customer owes nothing overall. Arithmetically certain — if the
   *      account is at zero then no individual bill on it is outstanding. This
   *      one CANNOT be dropped: cash taken on the Ledger is deliberately not
   *      tagged to any bill, so without it a fully-settled customer's bills
   *      would all read as owing.
   *
   * An archived bill is out of the reckoning entirely and is neither.
   */
  const isPaid = useCallback(
    (bill: BillWithCustomer) => {
      if (bill.status === 'archived') return false;
      if (settled.has(bill.customerId)) return true;
      const paid = paidOnBill.get(bill.id) ?? 0;
      return paid >= bill.grandTotal;
    },
    [settled, paidOnBill],
  );

  /*
   * A summary of the rows ON SCREEN — including archived ones when they are being
   * shown. It used to count only active bills, so with "Show archived" on the two
   * tiles contradicted each other: "Showing 10 · with archived" above a total that
   * covered 8 of them.
   *
   * This is a LIST total, not the shop's takings: it moves with the search box and
   * the 500-row cap. The Dashboard is where "what did we bill" is answered, and it
   * counts archived bills too — see the analytics note in billRepo.
   */
  const totals = useMemo(() => {
    const billed = bills.reduce<number>((sum, bill) => sum + bill.grandTotal, 0) as Paise;
    return { billed, count: bills.length };
  }, [bills]);

  /*
   * ⚠️ No day sections, and no gap between rows.
   *
   * The list used to be grouped under a heading per day, each bill in its own
   * floating card. The shop asked for the Gmail shape instead: every bill
   * already prints its own date on the right, so the heading said the same
   * thing a second time and cost a row of height each time the date changed.
   * Flush rows with a hairline between them fit roughly half again as many
   * bills on the tablet, which is what the screen is for.
   */

  /**
   * Bill actions live in a sheet, not an Alert.
   *
   * Android's AlertDialog only ever renders three buttons — positive, negative
   * and neutral. An Alert with six actions silently drops half of them, so Share,
   * Archive and Delete were simply unreachable on the device.
   */
  const actionOptions = useMemo(() => {
    if (actioning === null) return [];
    return [
      { id: 'edit', title: 'Edit', subtitle: 'Change the items or charges' },
      { id: 'paid', title: 'Mark paid', subtitle: 'Record this money as received' },
      { id: 'ledger', title: 'Open ledger', subtitle: `See ${actioning.customerName}'s account` },
      { id: 'print', title: 'Print', subtitle: 'Reprint this invoice' },
      { id: 'share', title: 'Share', subtitle: 'Send the PDF' },
      actioning.status === 'archived'
        ? { id: 'restore', title: 'Restore', subtitle: 'Show it in this list again' }
        : { id: 'archive', title: 'Archive', subtitle: 'Hide it from this list' },
      { id: 'delete', title: 'Delete', subtitle: 'Remove permanently' },
    ];
  }, [actioning]);

  const handleAction = useCallback(
    (id: string) => {
      const bill = actioning;
      setActioning(null);
      if (bill === null) return;

      switch (id) {
        case 'edit':
          // ⚠️ 'NewBill', not 'Billing'. The tab was renamed when the raised
          // action button landed, and this call site kept the old name — so
          // React Navigation was being asked for a route that does not exist,
          // which it answers by doing NOTHING. No error, no crash: the sheet
          // closed and the shop stayed on the list, which is exactly how it was
          // reported. Route names are strings, so nothing checked this.
          navigation.navigate('NewBill', { editBillId: bill.id });
          break;
        case 'paid':
          startMarkPaid(bill);
          break;
        case 'ledger':
          navigation.navigate('Ledger', { customerId: bill.customerId });
          break;
        case 'print':
          reprint(bill, 'print');
          break;
        case 'share':
          reprint(bill, 'share');
          break;
        case 'archive':
        case 'restore':
          setArchiving(bill);
          break;
        case 'delete':
          setDeleting(bill);
          break;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [actioning, navigation],
  );

  /**
   * Rebuild the invoice from the stored bill and its items. The PDF is
   * regenerated rather than reopened, because `pdf_uri` points at a file the user
   * may have since deleted from Downloads.
   */
  const reprint = useCallback(async (bill: BillWithCustomer, variant: 'print' | 'share') => {
    setBusy(true);
    try {
      const full = await getBill(bill.id);
      if (full === null) return;

      const path = await generateInvoicePdf(
        {
          header: full.header ?? 'Moira TMT',
          customerName: bill.customerName,
          displayDate: displayDate(full.billDate),
          lines: full.items,
          itemsTotal: full.itemsTotal,
          // Loading and unloading were not stored separately; the bill keeps one
          // labour figure, so it prints on the loading line.
          labourLoading: full.labourTotal,
          labourUnloading: 0 as Paise,
          totalBharis: full.items.reduce((sum, item) => sum + (item.bharis ?? 0), 0),
          freight: full.freight,
          oldBalance: full.oldBalance,
          grandTotal: full.grandTotal,
          totalWeightGrams: full.items.reduce((sum, item) => sum + (item.weightGrams ?? 0), 0),
        },
        variant,
      );

      if (variant === 'print') await printInvoice(path);
      else await shareInvoice(path);
    } catch (err) {
      console.warn('[history] reprint failed:', err);
      Alert.alert('Could not open', 'The bill could not be turned into a PDF.');
    } finally {
      setBusy(false);
    }
  }, []);

  const confirmArchive = useCallback(async () => {
    if (archiving === null) return;
    const bill = archiving;
    const next = bill.status === 'archived' ? 'active' : 'archived';
    setArchiving(null);

    try {
      await setBillStatus(bill.id, next);
      // Restoring is not a destruction, so it does not get the delete sound.
      if (next === 'archived') feedback.deleted();
      else feedback.undone();
      await load();
    } catch (err) {
      console.warn('[history] archive failed:', err);
      feedback.rejected();
      Alert.alert('Could not update', 'Please try again.');
    }
  }, [archiving, load]);

  const selectedBills = useMemo(
    () => bills.filter(bill => selectedIds.has(bill.id)),
    [bills, selectedIds],
  );

  /** The figure on the bulk bar. The bills' own totals — what paying would ATTEMPT. */
  const selectedTotal = useMemo(
    () => selectedBills.reduce<number>((sum, bill) => sum + bill.grandTotal, 0) as Paise,
    [selectedBills],
  );

  const toggleSelected = useCallback((id: string) => {
    setSelectedIds(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  /** Long-press starts selection with that row already ticked. */
  const beginSelection = useCallback((id: string) => {
    setSelecting(true);
    setSelectedIds(new Set([id]));
    feedback.itemAdded();
  }, []);

  const endSelection = useCallback(() => {
    setSelecting(false);
    setSelectedIds(new Set());
  }, []);

  /** Select-all covers only what is ON SCREEN — the search and archive filters apply. */
  const toggleSelectAll = useCallback(() => {
    setSelectedIds(current =>
      current.size === bills.length ? new Set() : new Set(bills.map(bill => bill.id)),
    );
  }, [bills]);

  /**
   * "Paid" — record the money for this bill as received.
   *
   * ⚠️ A payment belongs to the CUSTOMER, not to an invoice. There is no per-bill
   * allocation in the schema, and adding one would change what this app is: the
   * shop takes ₹20,000 against an account, not against invoice #4. So this records
   * the bill's total CAPPED at what the customer still owes overall. Without the
   * cap, marking a part-settled bill paid would push the account into credit —
   * and a credit is money the shop owes BACK, not a reduction in its receivables.
   */
  const settlementFor = useCallback(async (bill: BillWithCustomer) => {
    const balance = await getCustomerBalance(bill.customerId);
    const due = (balance === null ? 0 : balance.due) as Paise;

    if (due <= 0) {
      feedback.rejected();
      Alert.alert(
        'Already settled',
        `${bill.customerName} does not owe anything, so there is nothing to record.`,
      );
      return null;
    }

    return { due, amount: Math.min(bill.grandTotal, due) as Paise };
  }, []);

  /** Partial swipe, or the action sheet: work the figure out, then ask. */
  const startMarkPaid = useCallback(
    async (bill: BillWithCustomer) => {
      try {
        const settlement = await settlementFor(bill);
        if (settlement === null) return;
        setPaying({ bill, amount: settlement.amount, dueBefore: settlement.due });
      } catch (err) {
        console.warn('[history] mark paid lookup failed:', err);
      }
    },
    [settlementFor],
  );

  /**
   * Full swipe: record it immediately, with no confirmation.
   *
   * The safety here is the UNDO, not a dialog. A confirm sheet on the commonest
   * action in a busy shop costs a tap every single time to guard against a
   * mistake that happens rarely; an undo costs nothing until the mistake
   * actually happens, and then fixes it completely — the payment row is deleted,
   * so nothing is left behind in the ledger. That trade is the same one
   * `UndoBar` was introduced for, and it is only available because a payment is
   * genuinely reversible. Never wire a full swipe to something that is not.
   */
  const runMarkPaid = useCallback(
    async (bill: BillWithCustomer) => {
      try {
        const settlement = await settlementFor(bill);
        if (settlement === null) return;

        const payment = await recordPayment({
          customerId: bill.customerId,
          amount: settlement.amount,
          direction: 'received',
          note: `Bill dated ${displayDate(bill.billDate)}`,
          // The shop pointed at THIS bill, so the money is tagged to it. The
          // account balance is unaffected — see the note on `billId`.
          billId: bill.id,
        });

        // The register bell — with no sheet in the way, this IS the confirmation.
        feedback.paidInFull();
        // Added to the offer already on screen rather than replacing it, so a
        // burst of swipes can be taken back as a burst.
        setUndoPaid(prev =>
          prev === null
            ? {
                paymentIds: [payment.id],
                amount: settlement.amount,
                billTotal: bill.grandTotal,
              }
            : {
                paymentIds: [...prev.paymentIds, payment.id],
                amount: (prev.amount + settlement.amount) as Paise,
                billTotal: (prev.billTotal + bill.grandTotal) as Paise,
              },
        );
        await load();
      } catch (err) {
        console.warn('[history] full-swipe payment failed:', err);
        feedback.rejected();
        Alert.alert('Could not record', 'Please try again.');
      }
    },
    [settlementFor, load],
  );

  /**
   * Payments are written STRICTLY ONE AT A TIME, however fast the swipes arrive.
   *
   * ⚠️ This is a correctness guard, not a tidiness one. Every payment is capped
   * at what the customer still owes (see `settlementFor`), and that cap is read
   * from the database — so two overlapping swipes on the same customer both read
   * the balance from BEFORE either payment, and both write against it. Two bills
   * of ₹5,000 against a ₹6,000 balance would record ₹10,000 and push the account
   * ₹4,000 into credit, which per the `totalDue` rule is money the shop owes
   * BACK. Chaining makes the second swipe read the first one's result.
   *
   * A ref rather than state: nothing renders from it, and it must not be reset
   * by a re-render happening mid-gesture.
   */
  const payQueue = useRef<Promise<void>>(Promise.resolve());

  const markPaidNow = useCallback(
    (bill: BillWithCustomer) => {
      // `runMarkPaid` swallows its own failures, so the chain cannot be left
      // rejected — but catch anyway: one broken link would silently drop every
      // payment queued behind it.
      payQueue.current = payQueue.current.then(
        () => runMarkPaid(bill),
        () => runMarkPaid(bill),
      );
    },
    [runMarkPaid],
  );

  const undoPaidNow = useCallback(async () => {
    const entry = undoPaid;
    setUndoPaid(null);
    if (entry === null) return;

    try {
      // In sequence, and behind the same queue as the writes: undoing while a
      // swipe is still being recorded must not race it.
      payQueue.current = payQueue.current.then(async () => {
        for (const id of entry.paymentIds) await deletePayment(id);
        feedback.undone();
        await load();
      });
      await payQueue.current;
    } catch (err) {
      console.warn('[history] undo payment failed:', err);
      feedback.rejected();
      Alert.alert(
        'Could not undo',
        entry.paymentIds.length === 1
          ? 'The payment is still recorded.'
          : 'The payments are still recorded.',
      );
    }
  }, [undoPaid, load]);

  const confirmMarkPaid = useCallback(async () => {
    const entry = paying;
    setPaying(null);
    if (entry === null) return;

    try {
      await recordPayment({
        customerId: entry.bill.customerId,
        amount: entry.amount,
        direction: 'received',
        // Named so the ledger says which bill this was for, even though the money
        // itself is credited to the account.
        note: `Bill dated ${displayDate(entry.bill.billDate)}`,
        billId: entry.bill.id,
      });
      feedback.paymentRecorded();
      await load();
    } catch (err) {
      console.warn('[history] mark paid failed:', err);
      feedback.rejected();
      Alert.alert('Could not record', 'Please try again.');
    }
  }, [paying, load]);

  /** Look first, so the confirmation can say exactly what is about to happen. */
  const startArchivePaid = useCallback(async () => {
    try {
      const found = await findFullyPaidBills();
      if (found.length === 0) {
        Alert.alert('Nothing to archive', 'No customer has settled their account in full yet.');
        return;
      }
      setPaidBills(found);
    } catch (err) {
      console.warn('[history] find paid failed:', err);
    }
  }, []);

  const confirmArchivePaid = useCallback(async () => {
    const found = paidBills;
    setPaidBills(null);
    if (found === null || found.length === 0) return;

    setBusy(true);
    try {
      await archiveBills(found.map(bill => bill.id));

      // Reclaim the space the PDFs take, as the old "Delete Paid" did. Safe
      // because an invoice is regenerated from the stored bill, not reopened.
      await Promise.all(
        found.filter(bill => bill.pdfUri !== null).map(bill => deleteInvoicePdf(bill.pdfUri as string)),
      );
      feedback.deleted();
      await load();
    } catch (err) {
      console.warn('[history] archive paid failed:', err);
      feedback.rejected();
      Alert.alert('Could not archive', 'Please try again.');
    } finally {
      setBusy(false);
    }
  }, [paidBills, load]);

  /**
   * Pay every selected bill.
   *
   * Goes through the SAME `settleBills` the single-bill paths use, so the cap
   * and the ordering are not reimplemented here — it walks the selection one at
   * a time, re-reading the balance each time, which is what stops six bills for
   * one customer summing past what that customer actually owes.
   *
   * Queued behind `payQueue` like every other write, so a bulk action and a
   * swipe still in flight cannot interleave.
   */
  const confirmBulkPay = useCallback(async () => {
    const chosen = selectedBills;
    setBulkPaying(false);
    if (chosen.length === 0) return;

    setBusy(true);
    try {
      payQueue.current = payQueue.current.then(async () => {
        const result = await settleBills(chosen);

        if (result.settled.length === 0) {
          feedback.rejected();
          Alert.alert(
            'Nothing to record',
            'Those customers do not owe anything, so no payment was recorded.',
          );
          return;
        }

        feedback.paidInFull();
        // Same undo the swipes offer, holding every payment written — see the
        // note on `undoPaid`. billTotal is what was ATTEMPTED, so the bar can
        // explain a cap the same way a single payment does.
        setUndoPaid({
          paymentIds: result.paymentIds,
          amount: result.total,
          billTotal: chosen.reduce<number>((sum, bill) => sum + bill.grandTotal, 0) as Paise,
        });
        endSelection();
        await load();

        // Said plainly rather than left to be noticed: some of what was ticked
        // was already settled, so fewer payments were written than rows chosen.
        if (result.alreadySettled.length > 0) {
          Alert.alert(
            'Some were already settled',
            `${result.settled.length} payment${result.settled.length === 1 ? '' : 's'} recorded. ` +
              `${result.alreadySettled.length} bill${result.alreadySettled.length === 1 ? '' : 's'} ` +
              'belonged to customers who owed nothing, so nothing was recorded for those.',
          );
        }
      });
      await payQueue.current;
    } catch (err) {
      console.warn('[history] bulk pay failed:', err);
      feedback.rejected();
      Alert.alert('Could not record', 'Please try again.');
    } finally {
      setBusy(false);
    }
  }, [selectedBills, load, endSelection]);

  /**
   * Delete every selected bill.
   *
   * No undo — a bill carries its items, labour and freight, and there is nothing
   * to put back. That is why this one asks and the full-swipe payment does not.
   */
  const confirmBulkDelete = useCallback(async () => {
    const chosen = selectedBills;
    setBulkDeleting(false);
    if (chosen.length === 0) return;

    setBusy(true);
    try {
      for (const bill of chosen) await deleteBill(bill.id);
      feedback.deleted();
      endSelection();
      await load();
    } catch (err) {
      console.warn('[history] bulk delete failed:', err);
      feedback.rejected();
      Alert.alert('Could not delete', 'Some bills may not have been deleted. Please try again.');
      await load();
    } finally {
      setBusy(false);
    }
  }, [selectedBills, load, endSelection]);

  const confirmDelete = useCallback(async () => {
    if (deleting === null) return;
    const bill = deleting;
    setDeleting(null);

    try {
      await deleteBill(bill.id);
      feedback.deleted();
      await load();
    } catch (err) {
      console.warn('[history] delete failed:', err);
      feedback.rejected();
      Alert.alert('Could not delete', 'Please try again.');
    }
  }, [deleting, load]);

  return (
    <>
      <View style={styles.header}>
        <View style={styles.tiles}>
          <StatTile
            label="Billed"
            value={totals.billed}
            icon="cash-multiple"
            animate
            caption={`${totals.count} bill${totals.count === 1 ? '' : 's'}`}
          />
          <StatTile
            label="Showing"
            value={String(bills.length)}
            icon="file-document-outline"
            tone="primary"
            caption={showArchived ? 'With archived' : 'Active only'}
          />
        </View>

        <TextField
          label="Search"
          value={search}
          onChangeText={setSearch}
          placeholder="Customer name"
          trailingIcon={search === '' ? 'magnify' : 'close'}
          trailingAccessibilityLabel={search === '' ? 'Search' : 'Clear search'}
          onTrailingPress={() => setSearch('')}
        />

        {/*
          In selection mode the ordinary toolbar is REPLACED rather than added
          to. Show archived / Archive paid act on the whole list, so leaving them
          beside "Pay 4 · ₹1,20,000" would put two different scopes in one row and
          invite the shop to read the wrong one.
        */}
        {selecting ? (
          <View style={styles.toolbar}>
            <Button
              label={selectedIds.size === bills.length && bills.length > 0 ? 'Select none' : 'Select all'}
              icon="checkbox-multiple-marked-outline"
              variant="secondary"
              size="medium"
              fullWidth={false}
              disabled={busy || bills.length === 0}
              onPress={toggleSelectAll}
            />
            <Button
              label={`Pay${selectedIds.size > 0 ? ` · ${formatMoney(selectedTotal)}` : ''}`}
              icon="cash-check"
              variant="success"
              size="medium"
              fullWidth={false}
              disabled={busy || selectedIds.size === 0}
              onPress={() => setBulkPaying(true)}
            />
            <Button
              label="Delete"
              icon="delete-outline"
              variant="secondary"
              size="medium"
              fullWidth={false}
              disabled={busy || selectedIds.size === 0}
              onPress={() => setBulkDeleting(true)}
            />
            <Button
              label="Cancel"
              icon="close"
              variant="secondary"
              size="medium"
              fullWidth={false}
              disabled={busy}
              onPress={endSelection}
            />
          </View>
        ) : (
          <View style={styles.toolbar}>
            <Button
              label="Select"
              icon="checkbox-multiple-outline"
              variant="secondary"
              size="medium"
              fullWidth={false}
              onPress={() => setSelecting(true)}
            />
            <Button
              label={showArchived ? 'Hide archived' : 'Show archived'}
              icon={showArchived ? 'eye-off-outline' : 'archive-outline'}
              variant={showArchived ? 'primary' : 'secondary'}
              size="medium"
              fullWidth={false}
              onPress={() => setShowArchived(current => !current)}
            />
            <Button
              label="Archive paid"
              icon="check-all"
              variant="secondary"
              size="medium"
              fullWidth={false}
              disabled={busy}
              onPress={startArchivePaid}
            />
          </View>
        )}
      </View>

      <FlatList
        data={bills}
        keyExtractor={bill => bill.id}
        contentContainerStyle={[styles.list, { paddingBottom: spacing.xxl + tabBarSpace }]}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          loading ? null : (
            <EmptyState
              icon={search === '' ? 'file-document-outline' : 'magnify'}
              title={search === '' ? 'No bills yet' : 'No match'}
              message={
                search === ''
                  ? 'Bills appear here as soon as you save one.'
                  : `Nothing matches "${search.trim()}".`
              }
            />
          )
        }
        renderItem={({ item, index }) => (
          // Only the first rows animate in. A row that faded in when it was
          // recycled mid-scroll would arrive blank behind the finger — see the
          // note on Appear's `enabled`.
          <Appear
            from="below"
            delay={staggerDelay(index)}
            enabled={index < MAX_STAGGER_INDEX}>
          <View style={styles.row}>
            {/*
              ⚠️ In selection mode the row is NOT wrapped in a SwipeRow.

              A swipe that pays or deletes one bill while four others are ticked
              is genuinely ambiguous — the shop cannot tell which scope acted —
              and the two gestures fight for the same horizontal drag. So while
              selecting, a row does exactly one thing: tick or untick.
            */}
            {selecting ? (
              <ListRow
                icon={selectedIds.has(item.id) ? 'checkbox-marked' : 'checkbox-blank-outline'}
                title={item.customerName}
                titleBold
                subtitle={`${item.mode.toUpperCase()}${item.ownVehicle ? ' · own vehicle' : ''}`}
                amount={item.grandTotal}
                amountTone={
                  item.status === 'archived' ? 'muted' : isPaid(item) ? 'paid' : 'due'
                }
                amountCaption={displayDate(item.billDate)}
                badge={
                  item.status === 'archived'
                    ? { label: 'Archived', tone: 'neutral' }
                    : isPaid(item)
                      ? { label: 'Paid', tone: 'paid' }
                      : undefined
                }
                onPress={() => toggleSelected(item.id)}
                showChevron={false}
              />
            ) : (
            /*
              Swipe right to mark paid, left to delete. Editing moved to the tap
              sheet: taking money is the thing that happens fifty times a day and
              deserves the gesture, while editing a saved bill is a correction.
              Tapping still opens the full action sheet, so nothing is gesture-only.

              The gesture has two depths, and they are deliberately different
              promises. A SHORT swipe reveals the Paid button, and tapping it
              asks first — that path shows the figure and explains the cap when
              the customer owes less than the bill. A FULL swipe commits straight
              away and offers an undo instead. Fast when you are sure, careful
              when you are not, from the same gesture.
            */
            <SwipeRow
              leftAction={{
                label: 'Paid',
                icon: 'cash-check',
                tone: 'success',
                onPress: () => startMarkPaid(item),
              }}
              onLeftFullSwipe={() => markPaidNow(item)}
              rightAction={{
                label: 'Delete',
                icon: 'delete-outline',
                tone: 'danger',
                onPress: () => setDeleting(item),
              }}>
              <ListRow
                icon="file-document-outline"
                title={item.customerName}
                // The name is what the eye scans down a dense list — it is the
                // one thing on the row that tells you whose bill this is.
                titleBold
                subtitle={`${item.mode.toUpperCase()}${item.ownVehicle ? ' · own vehicle' : ''}`}
                amount={item.grandTotal}
                /*
                 * Green settled, red owing — the same reading Customers gives a
                 * balance, so the colour means the same thing on both screens.
                 * An archived bill has stopped counting towards any total, so it
                 * is muted rather than claimed as either. See `isPaid`.
                 */
                amountTone={
                  item.status === 'archived' ? 'muted' : isPaid(item) ? 'paid' : 'due'
                }
                amountCaption={displayDate(item.billDate)}
                badge={
                  item.status === 'archived'
                    ? { label: 'Archived', tone: 'neutral' }
                    : isPaid(item)
                      ? { label: 'Paid', tone: 'paid' }
                      : undefined
                }
                onPress={() => setActioning(item)}
                // Long-press is the other way in, and it is the one Android
                // users already know. It starts selection with this row ticked.
                onLongPress={() => beginSelection(item.id)}
                showChevron={false}
              />
            </SwipeRow>
            )}
          </View>
          </Appear>
        )}
      />

      <PickerSheet
        visible={actioning !== null}
        title={actioning === null ? '' : `${actioning.customerName} · ${formatMoney(actioning.grandTotal)}`}
        message={
          actioning === null ? undefined : `${actioning.mode.toUpperCase()} · ${displayDate(actioning.billDate)}`
        }
        options={actionOptions}
        onSelect={option => handleAction(option.id)}
        onCancel={() => setActioning(null)}
      />

      {/*
        Floats just clear of the navigation bar, which is itself floating over
        the list. `pointerEvents="box-none"` so the strip either side of the bar
        does not swallow taps on the rows underneath it.
      */}
      <View
        style={[styles.undoWrap, { bottom: tabBarSpace + spacing.md }]}
        pointerEvents="box-none">
        <UndoBar
          visible={undoPaid !== null}
          /*
           * The figure is here because nothing else showed it: this is the one
           * path that writes money with no sheet in the way, so the bar is the
           * shop's only chance to see WHAT was recorded before it is gone.
           */
          /*
           * ⚠️ Says so WHENEVER the figure recorded is not the bill's own total.
           *
           * The amount is capped at what the customer still owed, so swiping a
           * ₹3,16,763 bill against a ₹1,88,759 balance records the smaller
           * number. Showing that alone, next to a row reading ₹3,16,763, looked
           * to the shop like the app had invented a figure — the single most
           * alarming thing it has done. The cap is right; its silence was not.
           */
          message={
            undoPaid === null
              ? ''
              : undoPaid.amount < undoPaid.billTotal
                ? `Account cleared · ${formatMoney(undoPaid.amount)} of ${formatMoney(undoPaid.billTotal)} — the rest was already paid`
                : undoPaid.paymentIds.length === 1
                  ? `Payment recorded in full · ${formatMoney(undoPaid.amount)}`
                  : `${undoPaid.paymentIds.length} payments recorded · ${formatMoney(undoPaid.amount)}`
          }
          /*
           * Each payment in a burst gets the full window: without this the bar
           * would still be counting down from the FIRST swipe, so the third of
           * three quick settlements might have a second or two of undo left.
           */
          resetKey={undoPaid?.paymentIds.length ?? 0}
          /*
           * Longer than the default 5s. Everywhere else the undo backs up an
           * action the shop just confirmed on a sheet; here it backs up one that
           * committed on a gesture alone, so the window has to survive the
           * shopkeeper looking up at the customer before looking back.
           */
          duration={10000}
          onUndo={undoPaidNow}
          onDismiss={() => setUndoPaid(null)}
        />
      </View>

      {/*
        The message spells out the figure, and says plainly that the money lands
        on the ACCOUNT — a shopkeeper who thinks they have paid off one invoice in
        isolation would misread every balance afterwards. When the bill is worth
        more than the customer still owes, it also says why the smaller number is
        the one being recorded.
      */}
      <ConfirmSheet
        visible={paying !== null}
        title="Record this bill as paid?"
        message={
          paying === null
            ? ''
            : `${formatMoney(paying.amount)} will be recorded as received from ${
                paying.bill.customerName
              }, dated today.` +
              (paying.amount < paying.bill.grandTotal
                ? ` That is what is left of their ${formatMoney(
                    paying.dueBefore,
                  )} balance — less than the bill's ${formatMoney(
                    paying.bill.grandTotal,
                  )}, because part of it has already been paid.`
                : '') +
              ` They will then owe ${formatMoney(subtractMoney(paying.dueBefore, paying.amount))}.` +
              ' Payments are held against the customer, not against one invoice.'
        }
        confirmLabel="Record payment"
        icon="cash-check"
        onConfirm={confirmMarkPaid}
        onCancel={() => setPaying(null)}
      />

      <ConfirmSheet
        visible={archiving !== null}
        title={archiving?.status === 'archived' ? 'Restore this bill?' : 'Archive this bill?'}
        message={
          archiving === null
            ? ''
            : archiving.status === 'archived'
              ? `${archiving.customerName} · ${formatMoney(
                  archiving.grandTotal,
                )} will show in this list again and count towards what is owed.`
              : `${archiving.customerName} · ${formatMoney(
                  archiving.grandTotal,
                )} will be hidden from this list and stop counting towards what is owed. It is not deleted, and your sales figures do not change.`
        }
        confirmLabel={archiving?.status === 'archived' ? 'Restore' : 'Archive'}
        icon="archive-outline"
        onConfirm={confirmArchive}
        onCancel={() => setArchiving(null)}
      />

      <ConfirmSheet
        visible={paidBills !== null}
        title="Archive settled bills?"
        message={paidBills === null ? '' : archivePaidMessage(paidBills)}
        confirmLabel="Archive them"
        icon="check-all"
        onConfirm={confirmArchivePaid}
        onCancel={() => setPaidBills(null)}
      />

      <ConfirmSheet
        visible={deleting !== null}
        title="Delete this bill?"
        message={
          deleting === null
            ? ''
            : `${deleting.customerName} · ${formatMoney(deleting.grandTotal)} dated ${displayDate(
                deleting.billDate,
              )} will be removed permanently, along with its items. This cannot be undone.`
        }
        confirmLabel="Delete"
        destructive
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />

      {/*
        Bulk pay asks, where the full swipe does not.

        The swipe is one bill and its undo names the figure; this can be twenty
        across several customers, and the total is worth reading before it is
        committed. It also says up front that each bill is capped at what its
        customer still owes, because the recorded total will often be LESS than
        the figure on the button and that difference must not look like a fault.
      */}
      <ConfirmSheet
        visible={bulkPaying}
        title={`Record ${selectedIds.size} bill${selectedIds.size === 1 ? '' : 's'} as paid?`}
        message={`Up to ${formatMoney(selectedTotal)} will be recorded as received. Each bill is capped at what that customer still owes, so the total recorded may be less. You can undo this straight afterwards.`}
        confirmLabel="Record payments"
        icon="cash-check"
        onConfirm={confirmBulkPay}
        onCancel={() => setBulkPaying(false)}
      />

      <ConfirmSheet
        visible={bulkDeleting}
        title={`Delete ${selectedIds.size} bill${selectedIds.size === 1 ? '' : 's'}?`}
        message={`${formatMoney(selectedTotal)} of billing will be removed permanently, along with every item on those bills. Your sales figures will change. This cannot be undone. Payments already recorded are not deleted.`}
        confirmLabel="Delete"
        destructive
        onConfirm={confirmBulkDelete}
        onCancel={() => setBulkDeleting(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  /*
   * `gap` spaces the header's own children but leaves nothing between the last
   * of them and the list, which starts as an unbroken white surface — so the
   * toolbar pills sat right on the edge of the first bill. The padding is the
   * gutter between the two.
   */
  header: { paddingHorizontal: spacing.base, paddingBottom: spacing.base, gap: spacing.md },
  tiles: { flexDirection: 'row', gap: spacing.md },
  toolbar: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  // Full bleed: the rows are one continuous white surface against the canvas,
  // so nothing separates them but the hairline below.
  list: { paddingBottom: spacing.xxl },
  /*
   * The divider lives on the WRAPPER, not on the row inside it. A swipe slides
   * the row's own content sideways; a border on that content would travel with
   * it and leave a moving line across the green action pane.
   */
  row: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.border,
    backgroundColor: palette.surface,
  },
  undoWrap: { position: 'absolute', left: spacing.base, right: spacing.base },
});
