// src/design/Showcase.tsx
//
// Living gallery of the design system, rendered with realistic shop data so the
// components can be judged the way they will actually be seen — real names, real
// amounts, Hindi alongside English.
//
// It also demonstrates the two rules the system runs on, so this file should stay
// honest about them:
//   1. INK vs ACCENT — black is what you act on, indigo is what you read.
//   2. HYBRID structure — flat `Section`s for forms and totals, `Card` only for
//      things you tap as objects (a customer, a bill, a line item).
//
// This is a review screen, not part of the product. It is temporarily mounted in
// the tab bar in place of the "Coming Soon" Purchase stub; remove it in step 9.

import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';

import { fromRupees, paise, ZERO } from '../core/models/money';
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
  KeyValueRow,
  ListRow,
  MoneyText,
  NumberPad,
  palette,
  radius,
  Screen,
  Section,
  SegmentedControl,
  spacing,
  StatTile,
  TextField,
} from './index';

type Mode = 'tmt' | 'cement' | 'hardware';

const MODES = [
  { value: 'tmt' as const, label: 'TMT', icon: 'chart-timeline-variant' },
  { value: 'cement' as const, label: 'Cement', icon: 'cube-outline' },
  { value: 'hardware' as const, label: 'Hardware', icon: 'wrench-outline' },
];

const SWATCHES: ReadonlyArray<{ name: string; color: string; role: string }> = [
  // Primary and accent are the same indigo now — see the note in tokens/colors.
  { name: 'Primary', color: palette.primary, role: 'act on' },
  { name: 'Accent', color: palette.accent, role: 'read' },
  { name: 'Ink', color: palette.text, role: 'body text' },
  { name: 'Due', color: palette.danger, role: 'owed' },
  { name: 'Paid', color: palette.success, role: 'received' },
];

export default function Showcase() {
  const [mode, setMode] = useState<Mode>('tmt');
  const [name, setName] = useState('Raju Kumar');
  const [rate, setRate] = useState('56.50');
  const [pad, setPad] = useState('4200');
  const [amountSheet, setAmountSheet] = useState(false);
  const [confirm, setConfirm] = useState(false);

  return (
    <Screen scroll>
      <AppBar
        title="Design system"
        subtitle="Ink & accent · pills · hybrid structure"
        actions={[{ icon: 'printer', label: 'Print', onPress: () => {} }]}
      />

      {/* ── The two strong colours ───────────────────────────────────── */}
      <Section title="Colour roles">
        <View style={styles.swatchRow}>
          {SWATCHES.map(swatch => (
            <View key={swatch.name} style={styles.swatch}>
              <View style={[styles.swatchChip, { backgroundColor: swatch.color }]} />
              <AppText variant="label">{swatch.name}</AppText>
              <AppText variant="caption" tone="muted">
                {swatch.role}
              </AppText>
            </View>
          ))}
        </View>
        <AppText variant="caption" tone="muted">
          Black is the action. Indigo is the data. Money keeps its own two.
        </AppText>
      </Section>

      {/* ── Money ────────────────────────────────────────────────────── */}
      <Section title="Money">
        <View style={styles.tiles}>
          <StatTile label="Today's sales" value={fromRupees(48250)} icon="cash-multiple" caption="6 bills" />
          <StatTile
            label="Total due"
            value={fromRupees(132400)}
            icon="alert-circle-outline"
            tone="due"
            caption="9 customers"
          />
        </View>
        <View style={styles.tiles}>
          <StatTile
            label="Received"
            value={fromRupees(21000)}
            icon="check-circle-outline"
            tone="paid"
            caption="This week"
          />
          <StatTile label="Bills" value="14" icon="file-document-outline" tone="primary" caption="This month" />
        </View>
      </Section>

      {/* ── The big-number stack from the reference ──────────────────── */}
      <Section title="Amount sizes" sheet gap="sm">
        <View>
          <MoneyText value={fromRupees(48400)} size="display" />
          <AppText variant="label" tone="muted">
            Grand total · 14 bharis
          </AppText>
        </View>
        <Divider />
        <MoneyText value={fromRupees(132400)} size="large" tone="due" />
        <MoneyText value={paise(4840055)} size="row" tone="paid" showPaise />
        <MoneyText value={fromRupees(1250000)} size="body" compact />
        <AppText variant="caption" tone="muted">
          Indian grouping · tabular figures · ₹ only at the display edge
        </AppText>
      </Section>

      {/* ── Totals read as one block, so `sheet` earns its place ─────── */}
      <Section title="Bill total" sheet gap="xs">
        <KeyValueRow label="Items (3)" value={fromRupees(38400)} />
        <KeyValueRow label="Labour · मज़दूरी" value={fromRupees(1200)} />
        <KeyValueRow label="Freight · भाड़ा" value={fromRupees(1500)} />
        <KeyValueRow label="Old balance" value={fromRupees(7300)} tone="due" />
        <KeyValueRow label="Grand total" value={fromRupees(48400)} emphasis />
      </Section>

      {/* ── Controls ─────────────────────────────────────────────────── */}
      <Section title="Billing mode">
        <SegmentedControl segments={MODES} value={mode} onChange={setMode} accessibilityLabel="Billing mode" />
        <AppText variant="caption" tone="muted">
          Selected is a solid black pill — modes are labelled, never colour-coded.
        </AppText>
      </Section>

      <Section title="Inputs">
        <TextField
          label="Customer name"
          value={name}
          onChangeText={setName}
          required
          trailingIcon="close"
          onTrailingPress={() => setName('')}
          trailingAccessibilityLabel="Clear name"
        />
        <TextField
          label="Rate"
          value={rate}
          onChangeText={setRate}
          keyboardType="decimal-pad"
          numeric
          prefix="₹"
          suffix="/kg"
          helper="Per kilogram, before labour"
        />
        <TextField
          label="Vehicle number"
          value="WB 23 AB 4567"
          onChangeText={() => {}}
          editable={false}
          helper="Own vehicle — counts towards EMI"
        />
        <TextField
          label="Bharis"
          value="0"
          onChangeText={() => {}}
          numeric
          error="Enter at least one bhari"
        />
      </Section>

      <Section title="Buttons">
        <Button label="Save bill" icon="content-save" onPress={() => {}} />
        <Button label="Record payment" icon="cash-plus" variant="accent" onPress={() => setAmountSheet(true)} />
        <Button label="Share on WhatsApp" icon="whatsapp" variant="success" onPress={() => {}} />
        <Button label="Print invoice" icon="printer" variant="secondary" onPress={() => {}} />
        <Button label="Delete bill" icon="delete-outline" variant="danger" onPress={() => setConfirm(true)} />
        <Button label="Saving…" icon="content-save" loading onPress={() => {}} />
        <Button label="Add item" icon="plus" variant="ghost" onPress={() => {}} />
      </Section>

      {/* ── Cards, because each row IS a tappable object ─────────────── */}
      <Section title="Customers">
        <Card padded={false}>
          <ListRow
            avatarName="Raju Kumar"
            title="Raju Kumar"
            subtitle="Last bill 24 Jul · 3 bills"
            amount={fromRupees(12400)}
            amountTone="due"
            amountCaption="Due"
            onPress={() => {}}
          />
          <Divider inset />
          <ListRow
            avatarName="Sk Nasim"
            title="Sk Nasim"
            subtitle="Last bill 22 Jul · 8 bills"
            amount={ZERO}
            amountTone="paid"
            amountCaption="Settled"
            badge={{ label: 'Paid', tone: 'paid' }}
            onPress={() => {}}
          />
          <Divider inset />
          <ListRow
            icon="truck-outline"
            title="Freight — Moira trip"
            subtitle="20 Jul · Mahindra"
            amount={fromRupees(1500)}
            amountCaption="Own vehicle"
            onPress={() => {}}
          />
        </Card>
      </Section>

      <Section title="Status">
        <View style={styles.badges}>
          <Badge label="Paid" tone="paid" icon="check" />
          <Badge label="Due" tone="due" icon="alert-circle-outline" />
          <Badge label="Partial" tone="pending" icon="progress-clock" />
          <Badge label="Archived" tone="neutral" icon="archive-outline" />
          <Badge label="Quotation" tone="primary" icon="file-outline" />
        </View>
      </Section>

      <Section title="Number pad">
        <View style={styles.padDisplay}>
          <MoneyText value={fromRupees(Number(pad || 0))} size="large" />
        </View>
        <NumberPad value={pad} onChange={setPad} />
      </Section>

      <Section title="Empty state">
        <EmptyState
          icon="file-document-outline"
          title="No bills yet"
          message="Create your first bill and it will show up here."
          actionLabel="New bill"
          actionIcon="plus"
          onAction={() => {}}
        />
      </Section>

      <AmountSheet
        visible={amountSheet}
        title="Record payment"
        hint="Raju Kumar · Balance due ₹12,400"
        confirmLabel="Record"
        onConfirm={() => setAmountSheet(false)}
        onCancel={() => setAmountSheet(false)}
      />

      <ConfirmSheet
        visible={confirm}
        title="Delete this bill?"
        message="Bill #24 for Raju Kumar, ₹12,400. This cannot be undone."
        confirmLabel="Delete"
        destructive
        onConfirm={() => setConfirm(false)}
        onCancel={() => setConfirm(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', gap: spacing.md },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  padDisplay: { alignItems: 'flex-end' },
  swatchRow: { flexDirection: 'row', gap: spacing.md },
  swatch: { flex: 1, gap: 2 },
  swatchChip: { height: 44, borderRadius: radius.md, marginBottom: spacing.xs },
});
