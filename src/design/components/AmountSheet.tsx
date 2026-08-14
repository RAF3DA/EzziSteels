// src/design/components/AmountSheet.tsx

import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { formatMoney, parseMoney, ZERO, type Paise } from '../../core/models/money';
import { palette } from '../tokens/colors';
import { radius, shadow, spacing } from '../tokens/spacing';
import { AppText } from './AppText';
import { Button } from './Button';
import { NumberPad } from './NumberPad';

export type AmountSheetProps = {
  visible: boolean;
  title: string;
  /** Amount the sheet opens with. Pass ZERO to start empty. */
  initialValue?: Paise;
  /** Line under the title — "Balance due ₹4,200", "Freight for this bill". */
  hint?: string;
  confirmLabel?: string;
  onConfirm: (value: Paise) => void;
  onCancel: () => void;
};

/** Full-width numeric entry: the amount stays large and visible above the keypad. */
export function AmountSheet({
  visible,
  title,
  initialValue,
  hint,
  confirmLabel = 'Done',
  onConfirm,
  onCancel,
}: AmountSheetProps) {
  const [text, setText] = useState('');

  // Reset on each open so a previous entry never leaks into the next one.
  useEffect(() => {
    if (!visible) return;
    setText(initialValue && initialValue !== ZERO ? String(initialValue / 100) : '');
  }, [visible, initialValue]);

  const parsed = parseMoney(text);
  const preview = parsed ?? ZERO;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <Pressable style={styles.backdrop} onPress={onCancel} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <View style={styles.grabber} />

        <AppText variant="h2">{title}</AppText>
        {hint ? (
          <AppText variant="caption" tone="secondary">
            {hint}
          </AppText>
        ) : null}

        <View style={styles.display}>
          <AppText variant="display" numeric tone={parsed ? 'default' : 'muted'}>
            {formatMoney(preview)}
          </AppText>
        </View>

        <NumberPad value={text} onChange={setText} />

        <View style={styles.actions}>
          <Button label="Cancel" variant="secondary" onPress={onCancel} style={styles.action} />
          <Button
            label={confirmLabel}
            icon="check"
            onPress={() => onConfirm(preview)}
            disabled={parsed === null}
            style={styles.action}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: palette.overlay },
  sheet: {
    backgroundColor: palette.background,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.base,
    paddingBottom: spacing.xl,
    gap: spacing.md,
    ...shadow.sheet,
  },
  grabber: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: radius.pill,
    backgroundColor: palette.borderStrong,
    marginBottom: spacing.sm,
  },
  display: {
    backgroundColor: palette.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.border,
    paddingVertical: spacing.base,
    paddingHorizontal: spacing.lg,
    alignItems: 'flex-end',
  },
  actions: { flexDirection: 'row', gap: spacing.md },
  action: { flex: 1 },
});
