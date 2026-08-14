// src/design/index.ts
//
// Single import point for the design system:
//
//   import { Screen, Card, Button, MoneyText, theme } from '../../design';
//
// Screens must not import from '../tokens/...' directly, and must not declare a
// hex colour, a font size, or a padding number of their own.

export { theme, paperTheme, navigationTheme, glass, palette, chartSeries, categoryColors, fleetColors, materials, spacing, radius, touch, shadow, hitSlop, layout, textVariants, tabularNumbers } from './theme';
export type { AppTheme } from './theme';
export type { TextVariant } from './tokens/typography';

/** Motion tokens and one-shot primitives. Screens never write a duration. */
export { duration, easing, STAGGER, MAX_STAGGER_INDEX, staggerDelay, useReduceMotion } from './motion';
export { useCountUp } from './useCountUp';
export { usePulse } from './usePulse';
export { usePressScale } from './usePressScale';
export type { PressScale } from './usePressScale';
export { Appear } from './components/Appear';
export type { AppearProps, AppearFrom } from './components/Appear';

export { AppText } from './components/AppText';
export type { AppTextProps, TextTone } from './components/AppText';

export { AppBar } from './components/AppBar';
export type { AppBarProps, AppBarAction } from './components/AppBar';

export { AmountSheet } from './components/AmountSheet';
export type { AmountSheetProps } from './components/AmountSheet';

export { Avatar } from './components/Avatar';
export type { AvatarProps } from './components/Avatar';

export { BarChart } from './components/BarChart';
export type { BarChartProps, BarChartPoint, BarSegment } from './components/BarChart';

export { ChartLegend } from './components/ChartLegend';
export type { ChartLegendProps, LegendEntry } from './components/ChartLegend';

export { Badge } from './components/Badge';
export type { BadgeProps, BadgeTone } from './components/Badge';

export { Button } from './components/Button';
export type { ButtonProps, ButtonVariant, ButtonSize } from './components/Button';

export { Card } from './components/Card';
export type { CardProps, CardTone } from './components/Card';

export { ConfirmSheet } from './components/ConfirmSheet';
export type { ConfirmSheetProps } from './components/ConfirmSheet';

export { EmptyState } from './components/EmptyState';
export type { EmptyStateProps } from './components/EmptyState';

export { Divider, Spacer, SectionHeader, KeyValueRow } from './components/Layout';
export type { SectionHeaderProps, KeyValueRowProps } from './components/Layout';

export { AppTabBar } from './components/TabBar';
export type { AppTabBarProps, TabBarConfig, TabBarButton } from './components/TabBar';
/** Screens that own a list must leave room for the floating bar themselves. */
export { useTabBarSpace } from './tabBarSpace';
export { FleetChart } from './components/FleetChart';
export type { FleetChartPoint, FleetChartProps } from './components/FleetChart';
export { SalesTrendChart } from './components/SalesTrendChart';
export type { SalesTrendPoint, SalesTrendChartProps } from './components/SalesTrendChart';
export { ToggleRow } from './components/ToggleRow';
export type { ToggleRowProps } from './components/ToggleRow';
export { ListRow } from './components/ListRow';
export type { ListRowProps } from './components/ListRow';

export { MoneyText } from './components/MoneyText';
export type { MoneyTextProps, MoneySize } from './components/MoneyText';

export { NumberPad } from './components/NumberPad';
export type { NumberPadProps } from './components/NumberPad';

export { PickerSheet } from './components/PickerSheet';
export type { PickerSheetProps, PickerOption } from './components/PickerSheet';

export { ProgressBar } from './components/ProgressBar';
export type { ProgressBarProps } from './components/ProgressBar';

export { PromptSheet } from './components/PromptSheet';
export type { PromptSheetProps } from './components/PromptSheet';

export { ResultSheet } from './components/ResultSheet';
export type { ResultSheetProps, ResultSheetAction } from './components/ResultSheet';

export { Screen } from './components/Screen';
export type { ScreenProps } from './components/Screen';

export { Section } from './components/Section';
export type { SectionProps } from './components/Section';

export { SwipeRow } from './components/SwipeRow';
export type { SwipeRowProps, SwipeAction } from './components/SwipeRow';

export { UndoBar } from './components/UndoBar';
export type { UndoBarProps } from './components/UndoBar';

export { SegmentedControl } from './components/SegmentedControl';
export type { SegmentedControlProps, Segment } from './components/SegmentedControl';

export { StatTile } from './components/StatTile';
export type { StatTileProps, StatTone } from './components/StatTile';

export { TextField } from './components/TextField';
export type { TextFieldProps } from './components/TextField';
