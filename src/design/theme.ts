// src/design/theme.ts
//
// One theme object for the whole app, plus the react-native-paper MD3 theme
// derived from it so any Paper component still on screen (the legacy files, and
// Paper's Portal/Snackbar/Dialog) picks up the same colours instead of MD3 purple.

import { MD3LightTheme, type MD3Theme } from 'react-native-paper';
import { DefaultTheme as NavigationLightTheme, type Theme as NavigationTheme } from '@react-navigation/native';

import { glass, palette, chartSeries, categoryColors, fleetColors, materials } from './tokens/colors';
import { spacing, radius, touch, shadow, hitSlop, layout } from './tokens/spacing';
import { textVariants, tabularNumbers, fontWeight } from './tokens/typography';

export const theme = {
  colors: palette,
  chartSeries,
  categoryColors,
  spacing,
  radius,
  touch,
  shadow,
  hitSlop,
  layout,
  text: textVariants,
  tabularNumbers,
  fontWeight,
} as const;

export type AppTheme = typeof theme;

/** Paper MD3 theme mapped onto the app palette. */
export const paperTheme: MD3Theme = {
  ...MD3LightTheme,
  roundness: radius.md / 4, // Paper multiplies roundness by 4
  colors: {
    ...MD3LightTheme.colors,
    primary: palette.primary,
    onPrimary: palette.onPrimary,
    primaryContainer: palette.primarySoft,
    onPrimaryContainer: palette.onPrimarySoft,
    secondary: palette.primary,
    onSecondary: palette.onPrimary,
    secondaryContainer: palette.primarySoft,
    onSecondaryContainer: palette.onPrimarySoft,
    tertiary: palette.success,
    onTertiary: palette.textInverse,
    error: palette.danger,
    onError: palette.textInverse,
    errorContainer: palette.dangerSoft,
    onErrorContainer: palette.danger,
    background: palette.background,
    onBackground: palette.text,
    surface: palette.surface,
    onSurface: palette.text,
    surfaceVariant: palette.surfaceSunken,
    onSurfaceVariant: palette.textSecondary,
    outline: palette.border,
    outlineVariant: palette.border,
    scrim: palette.overlay,
  },
};

/** React Navigation theme, so screen backgrounds and headers match. */
export const navigationTheme: NavigationTheme = {
  ...NavigationLightTheme,
  colors: {
    ...NavigationLightTheme.colors,
    primary: palette.primary,
    background: palette.background,
    card: palette.surface,
    text: palette.text,
    border: palette.border,
    notification: palette.danger,
  },
};

export { glass, palette, chartSeries, categoryColors, fleetColors, materials, spacing, radius, touch, shadow, hitSlop, layout, textVariants, tabularNumbers };
