// src/design/components/PromptSheet.tsx
//
// A single text answer, asked properly.
//
// React Native's `Alert.prompt` is iOS-only, which is why the old screens built
// rename and "add note" flows out of inline panels and half-modal state. This is
// the one place the app asks for a line of text.

import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { palette } from '../tokens/colors';
import { radius, shadow, spacing } from '../tokens/spacing';
import { AppText } from './AppText';
import { Button } from './Button';
import { TextField } from './TextField';

export type PromptSheetProps = {
  visible: boolean;
  title: string;
  /** Explains the consequence, e.g. what a rename does and does not change. */
  message?: string;
  label: string;
  initialValue?: string;
  placeholder?: string;
  confirmLabel?: string;
  /** Return a message to block the submit and show it as a field error. */
  validate?: (value: string) => string | null;
  onConfirm: (value: string) => void;
  onCancel: () => void;
};

export function PromptSheet({
  visible,
  title,
  message,
  label,
  initialValue = '',
  placeholder,
  confirmLabel = 'Save',
  validate,
  onConfirm,
  onCancel,
}: PromptSheetProps) {
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);

  // Reset on each open so a previous answer never leaks into the next question.
  useEffect(() => {
    if (!visible) return;
    setValue(initialValue);
    setError(null);
  }, [visible, initialValue]);

  const submit = () => {
    const trimmed = value.trim();
    const problem = validate ? validate(trimmed) : trimmed === '' ? 'Enter a value' : null;
    if (problem !== null) {
      setError(problem);
      return;
    }
    onConfirm(trimmed);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={styles.backdrop} onPress={onCancel} accessibilityLabel="Dismiss" />
      <View style={styles.wrap} pointerEvents="box-none">
        <View style={styles.card}>
          <AppText variant="h2">{title}</AppText>
          {message ? (
            <AppText variant="body" tone="secondary">
              {message}
            </AppText>
          ) : null}

          <TextField
            label={label}
            value={value}
            onChangeText={text => {
              setValue(text);
              if (error !== null) setError(null);
            }}
            placeholder={placeholder}
            error={error ?? undefined}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={submit}
          />

          <View style={styles.actions}>
            <Button label="Cancel" variant="secondary" onPress={onCancel} style={styles.action} />
            <Button label={confirmLabel} icon="check" onPress={submit} style={styles.action} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: palette.overlay },
  wrap: { flex: 1, justifyContent: 'center', padding: spacing.xl },
  card: {
    backgroundColor: palette.surface,
    borderRadius: radius.xl,
    padding: spacing.xl,
    gap: spacing.md,
    ...shadow.raised,
  },
  actions: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xs },
  action: { flex: 1 },
});
