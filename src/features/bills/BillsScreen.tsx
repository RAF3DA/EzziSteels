// src/features/bills/BillsScreen.tsx
//
// Bills as its own tab again.
//
// It shared a tab with Customers for a while, behind a toggle, to get the tab
// bar down from six items. The raised New-bill button and the More tab solve
// that better: the two lists are different questions — "what was billed and
// when" versus "who owes what" — and answering one should not cost a toggle tap
// on the way in.
//
// The list itself still lives in features/history, which owns the bill queries.

import React from 'react';

import { BillsView } from '../history/HistoryScreen';
import { AppBar, Screen, spacing } from '../../design';
import { StyleSheet, View } from 'react-native';

export default function BillsScreen() {
  return (
    <Screen padded={false}>
      <View style={styles.chrome}>
        <AppBar title="Bills" subtitle="What was billed, and when" />
      </View>
      <BillsView />
    </Screen>
  );
}

const styles = StyleSheet.create({
  chrome: { paddingHorizontal: spacing.base, paddingBottom: spacing.sm },
});
