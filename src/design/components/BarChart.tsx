// src/design/components/BarChart.tsx
//
// A stacked bar chart, drawn with Views.
//
// No charting library. react-native-chart-kit (what the old Sales screen used)
// brings its own typography, colour handling and rounded-rect styling that none
// of the design tokens reach; for a column of stacked bars and a baseline that is
// more constraint than help.
//
// Design rules it follows:
//   · One value axis. Never two.
//   · Colour follows the ENTITY (Sariya is always the same colour), never its
//     rank in this period — so a change in the mix does not repaint the chart.
//   · Every bar in the window is drawn; only LABELS thin out, so the shape of the
//     period stays honest.
//   · A 2px gap between stacked segments instead of a stroke around each one.
//   · Marks are recessive: no gridlines, no axes. The chart is for SHAPE and MIX,
//     and the headline figures live in the stat tiles and the legend.
//
// TAP TO READ. The rule above used to say "no tooltips" as well, and the shop
// asked for the exact figure — reasonably, because a bar you cannot read is a
// picture of an answer rather than the answer. It stays honest to the rule by
// appearing only ON DEMAND: nothing is drawn over the chart until a bar is
// touched, so the resting state is still just shape and mix.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { formatMoneyCompact, type Paise } from '../../core/models/money';
import { palette } from '../tokens/colors';
import { radius, shadow, spacing } from '../tokens/spacing';
import { duration, easing, useReduceMotion } from '../motion';
import { AppText } from './AppText';

export type BarSegment = {
  /** Stable identity for the series — used as the React key, not for colour choice. */
  key: string;
  /**
   * Named `amount`, NOT `value`, on purpose.
   *
   * Reanimated's Babel plugin scans inline `style={{…}}` objects for `.value`
   * member access and assumes it is a SharedValue being read incorrectly. This
   * field is used as `flexGrow` inside an inline style, so calling it `value`
   * produced a "using shared value's .value inside reanimated inline style"
   * warning for every segment of every bar. It is money anyway, and everything
   * else that holds money in this codebase is called `amount`.
   *
   * A plain `number`, not `Paise`: the same bars serve delivery COUNTS on the
   * Vehicle screen. `formatValue` decides how the figure is rendered, so the
   * chart never assumes the quantity is money. Paise is assignable to number,
   * so money callers are unaffected.
   */
  amount: number;
  color: string;
};

export type BarChartPoint = {
  /** Short label under the bar, e.g. '24/7' or 'Jul'. */
  label: string;
  /**
   * The full name of the period, for the tooltip: 'July 2026' where `label` is
   * 'Jul'. The axis has to stay terse; the thing you tapped does not.
   */
  fullLabel?: string;
  /**
   * Always draw this label, whatever the thinning interval says. For the marker
   * that anchors a run of bars — the bucket where a new year starts.
   */
  anchor?: boolean;
  segments: readonly BarSegment[];
};

export type BarChartProps = {
  data: readonly BarChartPoint[];
  height?: number;
  /** Print the total above the tallest bar. On by default. */
  markPeak?: boolean;
  /** Roughly how many labels to fit. Every Nth is drawn so they never collide. */
  maxLabels?: number;
  /** How to render the peak figure. Defaults to compact money. */
  formatValue?: (total: number) => string;
  /**
   * Exact figure for the tooltip, where `formatValue` is the compact one used on
   * the axis. Tapping a bar to be told "₹1.9L" answers nothing the eye had not
   * already got from the height.
   */
  formatExact?: (total: number) => string;
  /** Display names for the stacked series, keyed by segment key. */
  segmentLabels?: Readonly<Record<string, string>>;
  /**
   * 'auto' thins the labels to fit — the last bar, then every Nth backwards.
   * 'anchors' draws ONLY the bars marked `anchor`, and nothing else: for a
   * multi-year view whose axis carries one label per year and no months.
   */
  labelMode?: 'auto' | 'anchors';
  style?: StyleProp<ViewStyle>;
};

function totalOf(point: BarChartPoint): number {
  return point.segments.reduce((sum, segment) => sum + segment.amount, 0);
}

/** Half the tooltip's width, used to keep it inside the chart at either end. */
const TOOLTIP_WIDTH = 168;

export function BarChart({
  data,
  height = 180,
  markPeak = true,
  maxLabels = 8,
  formatValue = total => formatMoneyCompact(total as Paise),
  formatExact,
  segmentLabels,
  labelMode = 'auto',
  style,
}: BarChartProps) {
  const peak = data.reduce((max, point) => Math.max(max, totalOf(point)), 0);
  // The FIRST bar that reaches the peak. Comparing every bar's total against the
  // peak instead would print the figure over each of them when two periods tie.
  const peakIndex = peak > 0 ? data.findIndex(item => totalOf(item) === peak) : -1;
  const labelEvery = Math.max(1, Math.ceil(data.length / maxLabels));
  const plotHeight = height - 22; // leaves room for the peak label

  const [selected, setSelected] = useState<number | null>(null);
  const [plotWidth, setPlotWidth] = useState(0);

  // Changing the range redraws the same chart with different numbers, and the
  // bars should grow again rather than jump — otherwise the only sign that a tap
  // did anything is that the shape is now different. Identity, not a counter, so
  // an unrelated re-render does not replay it.
  const signature = `${data.length}:${data[0]?.label ?? ''}:${data[data.length - 1]?.label ?? ''}`;

  // A selection belongs to the bars that were on screen when it was made. Keeping
  // it across a range change would move the readout onto a different period
  // without the shop touching it.
  useEffect(() => setSelected(null), [signature]);

  const onPlotLayout = useCallback((event: LayoutChangeEvent) => {
    setPlotWidth(event.nativeEvent.layout.width);
  }, []);

  const point = selected === null ? undefined : data[selected];

  return (
    <View style={[styles.wrap, style]}>
      <View style={[styles.plot, { height }]} onLayout={onPlotLayout}>
        {data.map((item, index) => {
          const total = totalOf(item);
          // A zero period still gets a sliver, so a gap reads as "no sales" rather
          // than as a missing bar.
          const barHeight = peak > 0 ? Math.max((total / peak) * plotHeight, 3) : 3;
          const dimmed = selected !== null && selected !== index;

          return (
            <Pressable
              key={`${item.label}-${index}`}
              style={styles.column}
              // Tapping the bar that is already open closes it — the readout has
              // no dismiss button, so the bar itself has to be one.
              onPress={() => setSelected(current => (current === index ? null : index))}
              accessibilityRole="button"
              accessibilityLabel={`${item.fullLabel ?? item.label}: ${(formatExact ?? formatValue)(
                total,
              )}`}>
              <GrowBar
                index={index}
                signature={signature}
                style={[styles.bar, { height: barHeight }, dimmed && styles.dimmed]}>
                {item.segments
                  .filter(segment => segment.amount > 0)
                  .map(segment => (
                    <View
                      key={segment.key}
                      style={{
                        // Share of THIS bar, so the stack always fills its height.
                        flexGrow: segment.amount,
                        flexBasis: 0,
                        backgroundColor: segment.color,
                      }}
                    />
                  ))}
                {total === 0 ? <View style={styles.emptyBar} /> : null}
              </GrowBar>
            </Pressable>
          );
        })}

        {/*
          The peak figure, floated over its own bar rather than laid out inside
          its column. A column is the chart's width divided by the number of
          bars — around 40dp on a two-year view — so a figure rendered inside one
          came out as "₹1....". It steps aside entirely while a bar is being
          read, rather than sitting under the readout arguing with it.
        */}
        {markPeak && selected === null && peakIndex >= 0 ? (
          <View
            pointerEvents="none"
            style={[
              styles.peak,
              { left: tooltipLeft(peakIndex, data.length, plotWidth), width: TOOLTIP_WIDTH },
            ]}>
            <AppText variant="caption" tone="accent" numeric numberOfLines={1} center>
              {formatValue(peak)}
            </AppText>
          </View>
        ) : null}

        {point !== undefined && selected !== null ? (
          <Tooltip
            point={point}
            total={totalOf(point)}
            format={formatExact ?? formatValue}
            segmentLabels={segmentLabels}
            left={tooltipLeft(selected, data.length, plotWidth)}
          />
        ) : null}
      </View>

      <View style={styles.labels}>
        {data.map((item, index) => {
          // In 'anchors' mode the axis carries only the marked bars. Otherwise:
          // always label the last one — "where does this end?" is asked first —
          // then work backwards at a fixed interval. The SELECTED bar is drawn
          // either way, so the axis agrees with the readout.
          const show =
            selected === index ||
            (labelMode === 'anchors'
              ? item.anchor === true
              : item.anchor === true || (data.length - 1 - index) % labelEvery === 0);
          return (
            <View key={`label-${item.label}-${index}`} style={styles.column}>
              {show ? (
                <AppText
                  variant="caption"
                  tone={selected === index ? 'accent' : 'muted'}
                  numberOfLines={1}
                  center>
                  {item.label}
                </AppText>
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

/**
 * Where the readout sits: over its own bar, clamped to the chart at either end.
 *
 * Without the clamp the first and last bars — the two most likely to be tapped,
 * since they are "where did this start" and "where are we now" — push it off the
 * edge of the card and it renders half cut off.
 */
function tooltipLeft(index: number, count: number, width: number): number {
  if (width <= 0) return 0;
  const centre = ((index + 0.5) / count) * width;
  return Math.max(0, Math.min(centre - TOOLTIP_WIDTH / 2, width - TOOLTIP_WIDTH));
}

/** The tapped bar's exact figures: the period, its total, and the mix inside it. */
function Tooltip({
  point,
  total,
  format,
  segmentLabels,
  left,
}: {
  point: BarChartPoint;
  total: number;
  format: (value: number) => string;
  segmentLabels?: Readonly<Record<string, string>>;
  left: number;
}) {
  const parts = point.segments.filter(segment => segment.amount > 0);

  return (
    <View style={[styles.tooltip, { left, width: TOOLTIP_WIDTH }]} pointerEvents="none">
      <AppText variant="caption" tone="secondary" numberOfLines={1}>
        {point.fullLabel ?? point.label}
      </AppText>
      <AppText variant="bodyStrong" numeric numberOfLines={1}>
        {total === 0 ? 'No sales' : format(total)}
      </AppText>

      {parts.length > 1
        ? parts.map(segment => (
            <View key={segment.key} style={styles.tooltipRow}>
              <View style={[styles.swatch, { backgroundColor: segment.color }]} />
              <AppText variant="caption" tone="secondary" numberOfLines={1} style={styles.tooltipName}>
                {segmentLabels?.[segment.key] ?? segment.key}
              </AppText>
              <AppText variant="caption" numeric numberOfLines={1}>
                {format(segment.amount)}
              </AppText>
            </View>
          ))
        : null}
    </View>
  );
}

/**
 * One bar, growing out of the baseline.
 *
 * `transformOrigin: 'bottom'` is what makes it grow rather than expand from its
 * middle — the bar is measured FROM the axis, so that is where it has to start.
 * scaleY on the native driver, not an animated height, because a height change
 * is a layout pass per frame for every bar in the chart.
 *
 * The sweep across the chart is capped at 8 bars' worth of delay: a year view
 * has 12 columns and an "All" view can have 30, and waiting a second and a half
 * for the last one to arrive turns a quick answer into a performance.
 */
function GrowBar({
  index,
  signature,
  style,
  children,
}: {
  index: number;
  signature: string;
  style: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const reduceMotion = useReduceMotion();
  const grow = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;

  useEffect(() => {
    if (reduceMotion) {
      grow.setValue(1);
      return;
    }

    grow.setValue(0);
    const animation = Animated.timing(grow, {
      toValue: 1,
      duration: duration.slow,
      delay: Math.min(index, 8) * 40,
      easing: easing.enter,
      useNativeDriver: true,
    });

    animation.start();
    return () => animation.stop();
  }, [grow, index, signature, reduceMotion]);

  return (
    <Animated.View style={[style, { transformOrigin: 'bottom', transform: [{ scaleY: grow }] }]}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  plot: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xs },
  column: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: spacing.xs },
  bar: {
    width: '100%',
    minWidth: 6,
    // Rounded at the DATA end only, square at the baseline. Rounding all four
    // corners turns a short bar into a floating pill and detaches it from the
    // axis it is measured against.
    borderTopLeftRadius: radius.sm,
    borderTopRightRadius: radius.sm,
    overflow: 'hidden',
    // 2px surface-coloured gaps between segments, rather than a stroke on each.
    gap: 2,
    backgroundColor: palette.surface,
  },
  emptyBar: { flex: 1, backgroundColor: palette.border },
  labels: { flexDirection: 'row', gap: spacing.xs },
  // The unselected bars recede rather than change colour: a category's colour
  // means the category and nothing else, so it cannot also carry "not chosen".
  dimmed: { opacity: 0.35 },
  tooltip: {
    position: 'absolute',
    top: 0,
    backgroundColor: palette.surface,
    borderRadius: radius.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    gap: 2,
    ...shadow.raised,
  },
  peak: { position: 'absolute', top: 0, alignItems: 'center' },
  tooltipRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  tooltipName: { flex: 1 },
  swatch: { width: 8, height: 8, borderRadius: 4 },
});
