// src/features/customers/CustomersTabScreen.tsx
//
// Customers as its own tab. See BillsScreen for why the shared Accounts tab was
// split back apart. The list is CustomersView in this same folder.

import React from 'react';
import { StyleSheet, View } from 'react-native';

import { CustomersView } from './CustomersScreen';
import { AppBar, Screen, spacing } from '../../design';

export default function CustomersTabScreen() {
  return (
    <Screen padded={false}>
      <View style={styles.chrome}>
        <AppBar title="Customers" subtitle="Who owes what" />
      </View>
      <CustomersView />
    </Screen>
  );
}

const styles = StyleSheet.create({
  chrome: { paddingHorizontal: spacing.base, paddingBottom: spacing.sm },
});
