// src/features/customers/CustomersScreen.tsx
//
// The screen that made ~200 lines of code disappear.
//
// history.tsx guessed at customer identity with hand-written Jaro-Winkler and
// Levenshtein scoring, a "find similar names" scan, a merge-suggestion dialog and
// a persisted list of dismissed suggestions — all because a customer was only a
// name string copied onto each bill. With a `customers` table and a UNIQUE
// normalized name, "Raju Kumar" and "raju kumar" cannot become two rows in the
// first place, so none of that machinery is needed. Merge stays as a deliberate
// action for genuinely different spellings ("Raju" vs "Raju Kumar"), and it is
// now two UPDATEs instead of a rewrite of every bill.

import React, { useCallback, useMemo, useState } from 'react';
import { Alert, FlatList, StyleSheet, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';

import { formatMoney, ZERO, type Paise } from '../../core/models/money';
import type { CustomerBalance } from '../../core/models/types';
import {
  deleteCustomer,
  listCustomerBalances,
  mergeCustomers,
  renameCustomer,
} from '../../core/repositories/customerRepo';
import { feedback } from '../../core/services/feedback';
import { takeWarm } from '../launch/prefetch';
import {
  Appear,
  Button,
  Card,
  ConfirmSheet,
  EmptyState,
  ListRow,
  MAX_STAGGER_INDEX,
  PickerSheet,
  PromptSheet,
  spacing,
  staggerDelay,
  StatTile,
  TextField,
  useTabBarSpace,
} from '../../design';

type SortKey = 'due' | 'name';

/**
 * The customers half of the Accounts tab.
 *
 * This is a VIEW, not a screen: `CustomersTabScreen` owns the `Screen` wrapper
 * and the `AppBar`. It stayed split that way after the shared Accounts tab was
 * broken back into two, because the list is also worth reusing elsewhere.
 */
export function CustomersView() {
  const tabBarSpace = useTabBarSpace();
  const navigation = useNavigation<{ navigate: (screen: string, params?: object) => void }>();

  const [rows, setRows] = useState<CustomerBalance[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortKey>('due');

  const [actioning, setActioning] = useState<CustomerBalance | null>(null);
  const [deleting, setDeleting] = useState<CustomerBalance | null>(null);
  const [renaming, setRenaming] = useState<CustomerBalance | null>(null);
  const [merging, setMerging] = useState<CustomerBalance | null>(null);
  const [mergeTarget, setMergeTarget] = useState<CustomerBalance | null>(null);

  const load = useCallback(async () => {
    try {
      // Prefetched behind the launch screen on a cold start, so the first paint
      // has balances on it. Consumed once; every later focus queries again.
      setRows(takeWarm('customers') ?? (await listCustomerBalances()));
    } catch (err) {
      console.warn('[customers] load failed:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  // Balances change whenever a bill is saved or a payment recorded elsewhere.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const totals = useMemo(() => {
    const due = rows.reduce<number>((sum, row) => sum + Math.max(row.due, 0), 0) as Paise;
    const owing = rows.filter(row => row.due > 0).length;
    return { due, owing };
  }, [rows]);

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const filtered =
      needle === '' ? rows : rows.filter(row => row.customer.normalizedName.includes(needle));

    return [...filtered].sort((a, b) =>
      sort === 'due' ? b.due - a.due : a.customer.name.localeCompare(b.customer.name),
    );
  }, [rows, search, sort]);

  const openLedger = useCallback(
    (row: CustomerBalance) => {
      navigation.navigate('Ledger', { customerId: row.customer.id });
    },
    [navigation],
  );

  /*
   * A sheet, not an Alert. Android draws at most THREE alert buttons and drops
   * the rest silently, so Cancel + Rename + Merge was already at the limit and
   * Delete would simply never have appeared.
   */
  const askAction = useCallback((row: CustomerBalance) => setActioning(row), []);

  const actionOptions = useMemo(() => {
    if (actioning === null) return [];
    const options = [
      { id: 'rename', title: 'Rename', subtitle: 'Fix a spelling — bills stay attached' },
      { id: 'merge', title: 'Merge into another', subtitle: 'Two names, one customer' },
    ];
    /*
     * Deleting is offered only for a customer with NO bills, because that is the
     * only case it can succeed — `deleteCustomer` refuses to orphan money, and an
     * option that always fails is worse than no option. Until now there was no
     * way at all to remove a name typed by mistake: merge assumes the two are the
     * same person, and rename leaves the wrong customer in the list.
     */
    if (actioning.billCount === 0) {
      options.push({ id: 'delete', title: 'Delete', subtitle: 'Remove this name — it has no bills' });
    }
    return options;
  }, [actioning]);

  const handleAction = useCallback(
    (id: string) => {
      const row = actioning;
      setActioning(null);
      if (row === null) return;
      if (id === 'rename') setRenaming(row);
      if (id === 'merge') setMerging(row);
      if (id === 'delete') setDeleting(row);
    },
    [actioning],
  );

  const confirmDelete = useCallback(async () => {
    const row = deleting;
    setDeleting(null);
    if (row === null) return;
    try {
      const ok = await deleteCustomer(row.customer.id);
      if (!ok) {
        // The guard fired: bills or payments arrived since the sheet opened, or
        // the customer holds a payment without ever having been billed.
        feedback.rejected();
        Alert.alert(
          'Cannot delete',
          `${row.customer.name} has bills or payments recorded. Delete those first, or use Merge to combine this name with another.`,
        );
        return;
      }
      feedback.deleted();
      await load();
    } catch (err) {
      console.warn('[customers] delete failed:', err);
      feedback.rejected();
      Alert.alert('Could not delete', 'Please try again.');
    }
  }, [deleting, load]);

  const confirmRename = useCallback(
    async (next: string) => {
      if (renaming === null) return;
      try {
        const ok = await renameCustomer(renaming.customer.id, next);
        if (!ok) {
          Alert.alert(
            'Name already used',
            `Another customer is already called "${next}". Use Merge instead to combine them.`,
          );
          return;
        }
        setRenaming(null);
        await load();
      } catch (err) {
        console.warn('[customers] rename failed:', err);
        Alert.alert('Could not rename', 'Please try again.');
      }
    },
    [renaming, load],
  );

  const confirmMerge = useCallback(async () => {
    if (merging === null || mergeTarget === null) return;
    try {
      await mergeCustomers(merging.customer.id, mergeTarget.customer.id);
      setMerging(null);
      setMergeTarget(null);
      await load();
    } catch (err) {
      console.warn('[customers] merge failed:', err);
      Alert.alert('Could not merge', 'Please try again.');
    }
  }, [merging, mergeTarget, load]);

  return (
    <>
      <View style={styles.header}>
        <View style={styles.tiles}>
          <StatTile
            label="Total due"
            value={totals.due}
            icon="alert-circle-outline"
            tone={totals.due > 0 ? 'due' : 'neutral'}
            animate
            caption={`${totals.owing} owing`}
          />
          <StatTile
            label="Customers"
            value={String(rows.length)}
            icon="account-group-outline"
            tone="primary"
            caption="All time"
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
          containerStyle={styles.search}
        />

        <View style={styles.sortRow}>
          <Button
            label="Most owed"
            icon="sort-descending"
            size="medium"
            fullWidth={false}
            variant={sort === 'due' ? 'primary' : 'secondary'}
            onPress={() => setSort('due')}
          />
          <Button
            label="By name"
            icon="sort-alphabetical-ascending"
            size="medium"
            fullWidth={false}
            variant={sort === 'name' ? 'primary' : 'secondary'}
            onPress={() => setSort('name')}
          />
        </View>
      </View>

      <FlatList
        data={visible}
        keyExtractor={row => row.customer.id}
        contentContainerStyle={[styles.list, { paddingBottom: spacing.xxl + tabBarSpace }]}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          loading ? null : (
            <EmptyState
              icon={search === '' ? 'account-group-outline' : 'magnify'}
              title={search === '' ? 'No customers yet' : 'No match'}
              message={
                search === ''
                  ? 'Customers appear here as soon as you save a bill for them.'
                  : `Nothing matches "${search.trim()}".`
              }
            />
          )
        }
        renderItem={({ item, index }) => (
          // First screenful only — a row that faded in as it was recycled into
          // view would arrive blank behind the finger. See Appear's `enabled`.
          <Appear
            from="below"
            delay={staggerDelay(index)}
            enabled={index < MAX_STAGGER_INDEX}
            style={index > 0 ? styles.rowSpacing : undefined}>
          <Card padded={false}>
            <ListRow
              avatarName={item.customer.name}
              title={item.customer.name}
              subtitle={
                item.billCount === 0
                  ? 'No bills'
                  : `${item.billCount} bill${item.billCount === 1 ? '' : 's'}${
                      item.lastBillDate === null ? '' : ` · last ${item.lastBillDate}`
                    }`
              }
              amount={item.due > 0 ? item.due : ZERO}
              amountTone={item.due > 0 ? 'due' : 'paid'}
              amountCaption={item.due > 0 ? 'Due' : 'Settled'}
              badge={item.due <= 0 && item.billCount > 0 ? { label: 'Paid', tone: 'paid' } : undefined}
              onPress={() => openLedger(item)}
              onLongPress={() => askAction(item)}
            />
          </Card>
          </Appear>
        )}
      />

      <PickerSheet
        visible={actioning !== null}
        title={actioning?.customer.name ?? ''}
        options={actionOptions}
        onSelect={option => handleAction(option.id)}
        onCancel={() => setActioning(null)}
      />

      <ConfirmSheet
        visible={deleting !== null}
        title="Delete this customer?"
        message={
          deleting === null
            ? ''
            : `${deleting.customer.name} has no bills, so nothing is lost. The name is removed from the list.`
        }
        confirmLabel="Delete"
        destructive
        icon="account-remove-outline"
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />

      <PromptSheet
        visible={renaming !== null}
        title="Rename customer"
        message="Bills reference the customer by id, so nothing else has to change — every bill and payment stays attached."
        label="Name"
        initialValue={renaming?.customer.name ?? ''}
        confirmLabel="Rename"
        validate={value => (value === '' ? 'Enter a name' : null)}
        onConfirm={confirmRename}
        onCancel={() => setRenaming(null)}
      />

      <PickerSheet
        visible={merging !== null && mergeTarget === null}
        title={merging === null ? '' : `Merge ${merging.customer.name} into…`}
        message="Every bill and payment moves across, then the old name is removed."
        options={rows
          .filter(row => merging !== null && row.customer.id !== merging.customer.id)
          .map(row => ({
            id: row.customer.id,
            title: row.customer.name,
            subtitle: `${row.billCount} bill${row.billCount === 1 ? '' : 's'} · ${formatMoney(row.due)} due`,
          }))}
        emptyMessage="There is no one else to merge into yet."
        onSelect={option => {
          const target = rows.find(row => row.customer.id === option.id);
          if (target) setMergeTarget(target);
        }}
        onCancel={() => setMerging(null)}
      />

      <ConfirmSheet
        visible={merging !== null && mergeTarget !== null}
        title="Merge these customers?"
        message={
          merging === null || mergeTarget === null
            ? ''
            : `${merging.customer.name} (${formatMoney(merging.due)} due) will be merged into ${
                mergeTarget.customer.name
              }. This cannot be undone.`
        }
        confirmLabel="Merge"
        destructive
        icon="account-multiple-outline"
        onConfirm={confirmMerge}
        onCancel={() => setMergeTarget(null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: spacing.base, gap: spacing.md },
  tiles: { flexDirection: 'row', gap: spacing.md },
  search: { marginTop: spacing.xs },
  sortRow: { flexDirection: 'row', gap: spacing.sm },
  list: { padding: spacing.base, paddingBottom: spacing.xxl },
  rowSpacing: { marginTop: spacing.sm },
});
