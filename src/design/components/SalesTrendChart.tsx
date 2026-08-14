// src/design/components/SalesTrendChart.tsx
//
// A single-series money chart for the dashboard. It deliberately keeps one
// axis and one clear series: this chart is about the shape of sales over time.
//
// TAP TO READ. The shop asked to see the exact figure behind a point, and a
// line chart is the case where that matters most — a bar has a height you can
// compare, but a point on a line is only a position. The readout follows the
// same rule as BarChart's: nothing is drawn over the chart until it is touched.

import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg';

import { formatMoney, formatMoneyCompact, type Paise } from '../../core/models/money';
import { palette } from '../tokens/colors';
import { radius, shadow, spacing } from '../tokens/spacing';
import { AppText } from './AppText';

export type SalesTrendPoint = {
  label: string;
  /** Unabbreviated period name for the readout — 'July 2026' where label is 'Jul'. */
  fullLabel?: string;
  /**
   * Always draw this label, whatever the thinning interval says. For the marker
   * that anchors a run of points — the bucket where a new year starts.
   */
  anchor?: boolean;
  amount: Paise;
};

export type SalesTrendChartProps = {
  data: readonly SalesTrendPoint[];
  height?: number;
  /**
   * 'auto' thins the labels to fit. 'anchors' draws ONLY the points marked
   * `anchor`: for a multi-year view whose axis carries one label per year.
   */
  labelMode?: 'auto' | 'anchors';
  style?: StyleProp<ViewStyle>;
};

const GRID_LINES = 4;
const TOOLTIP_WIDTH = 172;

/** Round the axis ceiling so the grid labels stay readable at a glance. */
function niceAxisMax(peak: number): number {
  if (peak <= 0) return 100;

  const magnitude = Math.pow(10, Math.floor(Math.log10(peak)));
  const scaled = peak / magnitude;
  const rounded = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10;
  return rounded * magnitude;
}

export function SalesTrendChart({
  data,
  height = 220,
  labelMode = 'auto',
  style,
}: SalesTrendChartProps) {
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);

  const padLeft = 40;
  const padRight = 8;
  const padTop = 12;
  const padBottom = 28;
  const plotWidth = Math.max(0, width - padLeft - padRight);
  const plotHeight = Math.max(0, height - padTop - padBottom);
  const maxAmount = niceAxisMax(Math.max(0, ...data.map(point => point.amount)));
  const x = (index: number) =>
    padLeft + (data.length <= 1 ? plotWidth / 2 : (plotWidth / (data.length - 1)) * index);
  const y = (amount: Paise) => padTop + plotHeight - (amount / maxAmount) * plotHeight;
  const linePoints = data.map((point, index) => `${x(index)},${y(point.amount)}`).join(' ');
  const labelEvery = Math.max(1, Math.ceil(data.length / 6));

  // A selection belongs to the series it was made on. Changing the range would
  // otherwise leave the readout sitting on a different period untouched.
  const signature = `${data.length}:${data[0]?.label ?? ''}:${data[data.length - 1]?.label ?? ''}`;
  useEffect(() => setSelected(null), [signature]);

  /**
   * Nearest point to the finger, not the point under it.
   *
   * The line is 2.5px wide and the marks are 4.5px across, so asking the shop to
   * hit one on a tablet held in one hand would make the feature useless. The
   * whole plot is the target and the x position picks the column.
   */
  const pick = useCallback(
    (touchX: number) => {
      if (data.length === 0 || plotWidth <= 0) return;
      const step = data.length <= 1 ? plotWidth : plotWidth / (data.length - 1);
      const index = Math.round((touchX - padLeft) / step);
      const clamped = Math.max(0, Math.min(index, data.length - 1));
      setSelected(current => (current === clamped ? null : clamped));
    },
    [data.length, plotWidth],
  );

  const point = selected === null ? undefined : data[selected];

  return (
    <View style={style} onLayout={onLayout}>
      {width > 0 && data.length > 0 ? (
        <View>
          <Svg width={width} height={height} accessibilityLabel="Sales trend chart">
            {Array.from({ length: GRID_LINES + 1 }).map((_, index) => {
              const amount = maxAmount - (maxAmount / GRID_LINES) * index;
              const gridY = padTop + (plotHeight / GRID_LINES) * index;
              return (
                <React.Fragment key={`grid-${index}`}>
                  <Line
                    x1={padLeft}
                    y1={gridY}
                    x2={padLeft + plotWidth}
                    y2={gridY}
                    stroke={palette.border}
                    strokeWidth={1}
                  />
                  <SvgText x={padLeft - 7} y={gridY + 4} fontSize={10} fill={palette.textSecondary} textAnchor="end">
                    {formatMoneyCompact(Math.round(amount) as Paise)}
                  </SvgText>
                </React.Fragment>
              );
            })}

            {/* The marker sits UNDER the line and the dots, so it never hides the
                data it is pointing at. */}
            {selected !== null && point !== undefined ? (
              <Line
                x1={x(selected)}
                y1={padTop}
                x2={x(selected)}
                y2={padTop + plotHeight}
                stroke={palette.textMuted}
                strokeWidth={1}
                strokeDasharray="3 3"
              />
            ) : null}

            <Polyline points={linePoints} fill="none" stroke={palette.accent} strokeWidth={2.5} />

            {data.map((item, index) => {
              // In 'anchors' mode the axis carries only the marked points — one
              // per year, nothing else. Otherwise thin to fit, keeping the last.
              // The selected point is drawn either way.
              const showLabel =
                index === selected ||
                (labelMode === 'anchors'
                  ? item.anchor === true
                  : item.anchor === true || index === data.length - 1 || index % labelEvery === 0);
              return (
                <React.Fragment key={`${item.label}-${index}`}>
                  <Circle
                    cx={x(index)}
                    cy={y(item.amount)}
                    r={index === selected ? 6.5 : 4.5}
                    fill={palette.accent}
                    stroke={index === selected ? palette.surface : undefined}
                    strokeWidth={index === selected ? 2 : 0}
                  />
                  {showLabel ? (
                    <SvgText
                      x={x(index)}
                      y={height - 7}
                      fontSize={10}
                      fill={index === selected ? palette.accent : palette.textSecondary}
                      textAnchor={index === 0 ? 'start' : index === data.length - 1 ? 'end' : 'middle'}>
                      {item.label}
                    </SvgText>
                  ) : null}
                </React.Fragment>
              );
            })}
          </Svg>

          {/* Over the SVG rather than inside it: react-native-svg elements do not
              take press handlers reliably across platforms, and one plot-wide
              target is what makes the nearest-point rule possible anyway. */}
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={event => pick(event.nativeEvent.locationX)}
            accessibilityRole="button"
            accessibilityLabel="Sales trend. Tap to read a period."
          />

          {point !== undefined && selected !== null ? (
            <View
              pointerEvents="none"
              style={[
                styles.tooltip,
                {
                  width: TOOLTIP_WIDTH,
                  // Clamped to the chart: the first and last points are the two
                  // most likely to be tapped, and unclamped the card renders half
                  // off the edge of the section.
                  left: Math.max(
                    0,
                    Math.min(x(selected) - TOOLTIP_WIDTH / 2, width - TOOLTIP_WIDTH),
                  ),
                  // Above the point, unless that would clip the top — then below.
                  top: Math.max(0, y(point.amount) - 62),
                },
              ]}>
              <AppText variant="bodyStrong" numeric numberOfLines={1}>
                {point.amount === 0 ? 'No sales' : formatMoney(point.amount)}
              </AppText>
              <AppText variant="caption" tone="secondary" numberOfLines={1}>
                {point.fullLabel ?? point.label}
              </AppText>
            </View>
          ) : null}
        </View>
      ) : (
        <View style={{ height }} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tooltip: {
    position: 'absolute',
    backgroundColor: palette.surface,
    borderRadius: radius.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    gap: 2,
    ...shadow.raised,
  },
});
