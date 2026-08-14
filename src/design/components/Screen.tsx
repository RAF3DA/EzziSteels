// src/design/components/Screen.tsx

import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { palette } from '../tokens/colors';
import { spacing, shadow, layout } from '../tokens/spacing';
import { useTabBarSpace } from '../tabBarSpace';

export type ScreenProps = {
  children: React.ReactNode;
  /** Wrap the content in a ScrollView. Off for screens that own a FlatList. */
  scroll?: boolean;
  /** Horizontal + top padding on the content. Off when the screen renders full-bleed rows. */
  padded?: boolean;
  /** Pinned to the bottom above the keyboard — the "Save bill" / "Record payment" action. */
  footer?: React.ReactNode;
  /** White instead of the app's grey. Use when the screen is one continuous sheet. */
  surface?: boolean;
  /**
   * Widen the content column past a single phone-width column. For reports and
   * anything genuinely tabular; not for forms, where a long line is harder to read.
   */
  wide?: boolean;
  edges?: readonly Edge[];
  contentContainerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
};

/**
 * Screen chrome in one place: safe-area insets, background, keyboard avoidance,
 * and a footer that stays reachable with one thumb.
 */
export function Screen({
  children,
  scroll = false,
  padded = true,
  footer,
  surface = false,
  wide = false,
  edges = ['top', 'left', 'right'],
  contentContainerStyle,
  style,
}: ScreenProps) {
  const background = surface ? palette.surface : palette.background;
  const column = { maxWidth: wide ? layout.maxContentWide : layout.maxContent };

  // The navigation bar floats over the content rather than sitting below it, so
  // the room it needs is left here. Zero outside the tabs.
  const tabBarSpace = useTabBarSpace();

  const body = scroll ? (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={[
        styles.scrollContent,
        styles.centerColumn,
        { paddingBottom: spacing.xxl + tabBarSpace },
      ]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}>
      <View style={[styles.column, column, padded && styles.padded, contentContainerStyle]}>
        {children}
      </View>
    </ScrollView>
  ) : (
    <View style={[styles.fill, styles.centerColumn]}>
      <View style={[styles.fill, styles.column, column, padded && styles.padded, contentContainerStyle]}>
        {children}
      </View>
    </View>
  );

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: background }, style]} edges={edges}>
      <StatusBar barStyle="dark-content" backgroundColor={background} />
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {body}
        {footer ? (
          // Sits ON the glass rather than under it: a Save button hidden behind
          // the navigation bar would be the worst possible thing to lose.
          <View style={[styles.footer, { paddingBottom: spacing.base + tabBarSpace }]}>
            <View style={[styles.column, column, styles.footerInner]}>{footer}</View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  padded: { paddingHorizontal: spacing.base },
  /** Centres the capped column when the screen is wider than it. */
  centerColumn: { alignItems: 'center' },
  column: { width: '100%', alignSelf: 'center' },
  scrollContent: { paddingTop: spacing.base, paddingBottom: spacing.xxl },
  footerInner: { paddingHorizontal: spacing.base },
  footer: {
    paddingTop: spacing.md,
    paddingBottom: spacing.base,
    alignItems: 'center',
    backgroundColor: palette.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: palette.border,
    ...shadow.sheet,
  },
});
