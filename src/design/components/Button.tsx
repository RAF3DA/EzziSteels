// src/design/components/Button.tsx

import React from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

import { palette } from '../tokens/colors';
import { radius, spacing, touch } from '../tokens/spacing';
import { usePressScale } from '../usePressScale';
import { AppText, type TextTone } from './AppText';

export type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'danger' | 'success' | 'ghost';
export type ButtonSize = 'large' | 'medium';

type VariantStyle = { container: ViewStyle; tone: TextTone; iconColor: string; pressedBg: string };

const variants: Record<ButtonVariant, VariantStyle> = {
  /** The action colour: near-black. Save, confirm, the one thing to do next. */
  primary: {
    container: { backgroundColor: palette.primary, borderColor: palette.primary },
    tone: 'inverse',
    iconColor: palette.onPrimary,
    pressedBg: palette.primaryPressed,
  },
  /** Indigo. For an emphasis action that is not THE action — never both on one screen. */
  accent: {
    container: { backgroundColor: palette.accent, borderColor: palette.accent },
    tone: 'inverse',
    iconColor: palette.textInverse,
    pressedBg: palette.accentPressed,
  },
  secondary: {
    container: { backgroundColor: palette.surface, borderColor: palette.borderStrong },
    tone: 'default',
    iconColor: palette.text,
    pressedBg: palette.surfaceSunken,
  },
  danger: {
    container: { backgroundColor: palette.danger, borderColor: palette.danger },
    tone: 'inverse',
    iconColor: palette.textInverse,
    pressedBg: '#8E1E17',
  },
  success: {
    container: { backgroundColor: palette.success, borderColor: palette.success },
    tone: 'inverse',
    iconColor: palette.textInverse,
    pressedBg: '#08542A',
  },
  ghost: {
    container: { backgroundColor: 'transparent', borderColor: 'transparent' },
    tone: 'accent',
    iconColor: palette.accent,
    pressedBg: palette.accentSoft,
  },
};

export type ButtonProps = {
  /** Required. This app has no icon-only buttons — the users read the word, not the glyph. */
  label: string;
  onPress: () => void;
  icon?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  /** Stretch to the width of its parent. On by default: primary actions span the screen. */
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({
  label,
  onPress,
  icon,
  variant = 'primary',
  size = 'large',
  disabled = false,
  loading = false,
  fullWidth = true,
  style,
}: ButtonProps) {
  const v = variants[variant];
  const inactive = disabled || loading;
  const press = usePressScale();

  return (
    // The scale lives on a WRAPPER, not on the Pressable itself: the Pressable's
    // style is a function of `pressed`, and an animated transform cannot be
    // merged into a style function without recreating it on every frame.
    <Animated.View
      style={[
        fullWidth ? styles.fullWidth : styles.auto,
        { transform: [{ scale: press.scale }] },
        style,
      ]}>
    <Pressable
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      // NO android_ripple here, deliberately. On Android the ripple drawable owns
      // the view's native background, so when `variant` changes on a mounted
      // button the JS backgroundColor updates but the drawable keeps the old one.
      // Selected chips kept the previous background while their label switched to
      // white — white on white, so the text vanished. Press feedback is done with
      // an explicit pressed background instead, which repaints correctly.
      style={({ pressed }) => [
        styles.base,
        size === 'large' ? styles.large : styles.medium,
        v.container,
        // Stretch inside the wrapper, which is what the parent's layout sees.
        styles.fill,
        inactive && styles.disabled,
        pressed && !inactive && { backgroundColor: v.pressedBg, borderColor: v.pressedBg },
      ]}>
      <View style={styles.content}>
        {loading ? (
          <ActivityIndicator size="small" color={v.iconColor} />
        ) : icon ? (
          <Icon name={icon} size={size === 'large' ? 22 : 18} color={inactive ? palette.disabledText : v.iconColor} />
        ) : null}
        <AppText
          variant={size === 'large' ? 'bodyStrong' : 'label'}
          tone={inactive ? 'muted' : v.tone}
          numberOfLines={1}>
          {label}
        </AppText>
      </View>
    </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    // Pills, per the reference — every tappable control is fully rounded.
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.base,
  },
  large: { minHeight: touch.min },
  medium: { minHeight: touch.compact },
  fullWidth: { alignSelf: 'stretch' },
  auto: { alignSelf: 'flex-start' },
  /** The button fills the animated wrapper that now carries its width. */
  fill: { alignSelf: 'stretch' },
  content: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  disabled: { backgroundColor: palette.disabledSurface, borderColor: palette.disabledSurface },
});
