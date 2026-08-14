// src/design/components/NumberPad.tsx

import React, { useCallback } from 'react';
import { Pressable, StyleSheet, Vibration, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

import { palette } from '../tokens/colors';
import { radius, spacing, touch } from '../tokens/spacing';
import { AppText } from './AppText';

type Key = { id: string; label?: string; icon?: string; kind: 'digit' | 'dot' | 'back' | 'clear' };

const KEYS: readonly Key[] = [
  { id: '1', label: '1', kind: 'digit' },
  { id: '2', label: '2', kind: 'digit' },
  { id: '3', label: '3', kind: 'digit' },
  { id: '4', label: '4', kind: 'digit' },
  { id: '5', label: '5', kind: 'digit' },
  { id: '6', label: '6', kind: 'digit' },
  { id: '7', label: '7', kind: 'digit' },
  { id: '8', label: '8', kind: 'digit' },
  { id: '9', label: '9', kind: 'digit' },
  { id: '00', label: '00', kind: 'digit' },
  { id: '0', label: '0', kind: 'digit' },
  { id: 'back', icon: 'backspace-outline', kind: 'back' },
];

export type NumberPadProps = {
  /** The raw text being edited, e.g. "1250.5". Controlled by the caller. */
  value: string;
  onChange: (next: string) => void;
  /** Permit a decimal point. Off for counts (bharis, bags, trips). */
  allowDecimal?: boolean;
  /** Max digits after the point. Default 2. */
  decimals?: number;
  /** Long-press backspace clears the field. On by default. */
  allowClear?: boolean;
  haptics?: boolean;
};

/**
 * Big on-screen keypad for amounts.
 *
 * The system keyboard puts ₹ digits on tiny keys next to a spacebar the user
 * never needs, and covers the running total while typing. These keys are 64dp
 * and the total stays visible above them.
 */
export function NumberPad({
  value,
  onChange,
  allowDecimal = true,
  decimals = 2,
  allowClear = true,
  haptics = true,
}: NumberPadProps) {
  const press = useCallback(
    (key: Key) => {
      if (haptics) Vibration.vibrate(10);

      if (key.kind === 'back') {
        onChange(value.slice(0, -1));
        return;
      }
      if (key.kind === 'clear') {
        onChange('');
        return;
      }
      if (key.kind === 'dot') {
        if (!allowDecimal || value.includes('.')) return;
        onChange(value === '' ? '0.' : value + '.');
        return;
      }

      const digits = key.label ?? '';
      const next = value === '0' ? digits : value + digits;

      const dot = next.indexOf('.');
      if (dot !== -1 && next.length - dot - 1 > decimals) return;
      if (next.replace('.', '').length > 12) return;

      onChange(next);
    },
    [allowDecimal, decimals, haptics, onChange, value],
  );

  const keys: readonly Key[] = allowDecimal
    ? [...KEYS.slice(0, 9), { id: 'dot', label: '.', kind: 'dot' }, ...KEYS.slice(10)]
    : KEYS;

  return (
    <View style={styles.pad}>
      {keys.map(key => (
        <Pressable
          key={key.id}
          onPress={() => press(key)}
          onLongPress={allowClear && key.kind === 'back' ? () => onChange('') : undefined}
          accessibilityRole="button"
          accessibilityLabel={key.kind === 'back' ? 'Backspace' : key.label}
          // No android_ripple — see the note in Button.tsx.
          style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}>
          {key.icon ? (
            <Icon name={key.icon} size={26} color={palette.text} />
          ) : (
            <AppText variant="h1" numeric>
              {key.label}
            </AppText>
          )}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  pad: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  key: {
    width: '31.5%',
    minHeight: 64,
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: radius.md,
    minWidth: touch.min,
  },
  keyPressed: { backgroundColor: palette.primarySoft, borderColor: palette.primarySoftBorder },
});
