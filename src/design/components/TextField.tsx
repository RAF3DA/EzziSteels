// src/design/components/TextField.tsx

import React, { forwardRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

import { palette } from '../tokens/colors';
import { radius, spacing, touch } from '../tokens/spacing';
import { textVariants, tabularNumbers } from '../tokens/typography';
import { AppText } from './AppText';

export type TextFieldProps = Omit<TextInputProps, 'style'> & {
  label: string;
  /** Shown under the field in red. Presence of this also outlines the field. */
  error?: string;
  /** Shown under the field in grey when there is no error. */
  helper?: string;
  /** Leading unit or symbol inside the field, e.g. "₹" or "kg". */
  prefix?: string;
  suffix?: string;
  /** Trailing tappable icon — clear, calendar, scan. Needs an accessibility label. */
  trailingIcon?: string;
  trailingAccessibilityLabel?: string;
  onTrailingPress?: () => void;
  /** Right-align and tabularise the value. On for money and quantities. */
  numeric?: boolean;
  required?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
};

/**
 * Labelled input at 56dp. The label sits above the field rather than floating
 * inside it — a floating label disappears once there is a value, which is the
 * moment a user glancing at a half-filled bill most needs it.
 */
export const TextField = forwardRef<TextInput, TextFieldProps>(function TextField(
  {
    label,
    error,
    helper,
    prefix,
    suffix,
    trailingIcon,
    trailingAccessibilityLabel,
    onTrailingPress,
    numeric = false,
    required = false,
    containerStyle,
    editable = true,
    ...inputProps
  },
  ref,
) {
  const [focused, setFocused] = useState(false);

  return (
    <View style={[styles.container, containerStyle]}>
      <View style={styles.labelRow}>
        <AppText variant="label" tone="secondary">
          {label}
        </AppText>
        {required ? (
          <AppText variant="label" tone="danger">
            *
          </AppText>
        ) : null}
      </View>

      <View
        style={[
          styles.field,
          focused && styles.fieldFocused,
          !!error && styles.fieldError,
          !editable && styles.fieldDisabled,
        ]}>
        {prefix ? (
          <AppText variant="body" tone="secondary">
            {prefix}
          </AppText>
        ) : null}

        <TextInput
          ref={ref}
          editable={editable}
          placeholderTextColor={palette.textMuted}
          selectionColor={palette.primary}
          accessibilityLabel={label}
          {...inputProps}
          onFocus={e => {
            setFocused(true);
            inputProps.onFocus?.(e);
          }}
          onBlur={e => {
            setFocused(false);
            inputProps.onBlur?.(e);
          }}
          style={[styles.input, numeric && styles.inputNumeric]}
        />

        {suffix ? (
          <AppText variant="body" tone="secondary">
            {suffix}
          </AppText>
        ) : null}

        {trailingIcon ? (
          <Pressable
            onPress={onTrailingPress}
            disabled={!onTrailingPress}
            accessibilityRole="button"
            accessibilityLabel={trailingAccessibilityLabel ?? label}
            style={styles.trailing}>
            <Icon name={trailingIcon} size={22} color={palette.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      {error ? (
        <AppText variant="caption" tone="danger">
          {error}
        </AppText>
      ) : helper ? (
        <AppText variant="caption" tone="muted">
          {helper}
        </AppText>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  labelRow: { flexDirection: 'row', gap: 2 },
  field: {
    minHeight: touch.min,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: radius.md,
    backgroundColor: palette.surface,
  },
  fieldFocused: { borderColor: palette.primary, borderWidth: 2, paddingHorizontal: spacing.md - 1 },
  fieldError: { borderColor: palette.danger },
  fieldDisabled: { backgroundColor: palette.disabledSurface, borderColor: palette.disabledSurface },
  input: {
    flex: 1,
    paddingVertical: spacing.sm,
    color: palette.text,
    ...textVariants.body,
  },
  inputNumeric: { textAlign: 'right', ...tabularNumbers },
  trailing: {
    width: touch.compact - spacing.base,
    height: touch.compact - spacing.base,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
