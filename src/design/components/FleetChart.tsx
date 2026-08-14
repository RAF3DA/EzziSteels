// src/design/components/FleetChart.tsx
//
// Trips and money, owned versus hired, in one chart.
//
// Four series on two axes: grouped BARS for the number of trips (left axis) and
// LINES for the money those trips made (right axis). That combination is the
// whole point — a month can be mostly own-vehicle by trip count while most of
// the money came from two large hired loads, and no single-series chart shows
// that.
//
// ⚠️ TWO AXES, WHICH IS NORMALLY A RULE THIS APP DOES NOT BREAK.
// A second axis lets you put the crossover anywhere you like by rescaling, so
// bars and lines here must NOT be read against each other — only each series
// against its own axis. It is done because the shop asked for exactly this
// picture, and it is made as honest as it can be: both axes are labelled and
// tinted to their series, both start at zero, and the value labels are printed
// so nobody has to measure a height against the wrong scale.
//
// Drawn with react-native-svg rather than Views. Bars alone can be Views (see
// BarChart), but a line series needs real polylines, and having bars and lines
// share one coordinate system is what keeps them aligned.

import React, { useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, G, Line, Polyline, Rect, Text as SvgText } from 'react-native-svg';

import { formatMoneyCompact, type Paise } from '../../core/models/money';
import { palette, fleetColors } from '../tokens/colors';
import { radius, spacing } from '../tokens/spacing';
import { AppText } from './AppText';

export type FleetChartPoint = {
  /** Short axis label, e.g. 'Aug'. */
  label: string;
  ownTrips: number;
  hiredTrips: number;
  ownMoney: Paise;
  hiredMoney: Paise;
};

export type FleetChartProps = {
  data: readonly FleetChartPoint[];
  height?: number;
  style?: StyleProp<ViewStyle>;
};

/**
 * Axis top, chosen so it divides EXACTLY by the number of gridlines.
 *
 * Picking a round max and then slicing it into N parts is what produces an axis
 * reading 5, 4, 3, 1, 0 — the steps are fractional and rounding collapses two of
 * them. Choosing the STEP first and multiplying back up guarantees every label
 * is distinct and evenly spaced, at the cost of a little headroom above the peak.
 *
 * `minStep` keeps the trips axis on whole numbers: half a trip is not a thing.
 */
function niceAxisMax(peak: number, divisions: number, minStep: number): number {
  if (peak <= 0) return minStep * divisions;

  const raw = peak / divisions;
  const magnitude = Math.pow(10, Math.floor(Math.log10(raw)));
  const scaled = raw / magnitude;
  const niceScaled = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10;

  const step = Math.max(minStep, niceScaled * magnitude);
  return step * divisions;
}

/** Compact count: 1200 → '1.2K'. Keeps the left axis narrow. */
function formatCount(value: number): string {
  if (value >= 1000) {
    const thousands = value / 1000;
    return `${thousands % 1 === 0 ? thousands : thousands.toFixed(1)}K`;
  }
  return `${value}`;
}

const GRID_LINES = 4;

export function FleetChart({ data, height = 260, style }: FleetChartProps) {
  // Measured rather than assumed: the chart sits inside a padded card whose
  // width depends on the tablet, and SVG needs real pixels to place text.
  const [width, setWidth] = useState(0);
  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);

  const padLeft = 34;
  const padRight = 46;
  const padTop = 18;
  const padBottom = 26;

  const plotWidth = Math.max(0, width - padLeft - padRight);
  const plotHeight = Math.max(0, height - padTop - padBottom);

  const peakTrips = Math.max(1, ...data.map(p => Math.max(p.ownTrips, p.hiredTrips)));
  const peakMoney = Math.max(1, ...data.map(p => Math.max(p.ownMoney, p.hiredMoney)));
  // Whole trips; money to the nearest rupee (100 paise), never fractions of one.
  const maxTrips = niceAxisMax(peakTrips, GRID_LINES, 1);
  const maxMoney = niceAxisMax(peakMoney, GRID_LINES, 100);

  const slot = data.length > 0 ? plotWidth / data.length : 0;
  // Two bars centred in each slot with a hair of space between them.
  const barWidth = Math.max(4, Math.min(26, slot * 0.3));
  const barGap = 2;

  const tripY = (value: number) => padTop + plotHeight - (value / maxTrips) * plotHeight;
  const moneyY = (value: number) => padTop + plotHeight - (value / maxMoney) * plotHeight;
  const slotCentre = (index: number) => padLeft + slot * index + slot / 2;

  const ownLine = data.map((p, i) => `${slotCentre(i)},${moneyY(p.ownMoney)}`).join(' ');
  const hiredLine = data.map((p, i) => `${slotCentre(i)},${moneyY(p.hiredMoney)}`).join(' ');

  return (
    <View style={style}>
      <View style={styles.legend}>
        <LegendKey color={fleetColors.own} label="Trips (Own)" shape="bar" />
        <LegendKey color={fleetColors.hired} label="Trips (Hired)" shape="bar" />
        <LegendKey color={fleetColors.own} label="Money (Own)" shape="line" />
        <LegendKey color={fleetColors.hired} label="Money (Hired)" shape="line" />
      </View>

      <View onLayout={onLayout}>
        {width > 0 && data.length > 0 ? (
          <Svg width={width} height={height}>
            {/* Gridlines, recessive: they orient the eye without competing. */}
            {Array.from({ length: GRID_LINES + 1 }).map((_, i) => {
              const y = padTop + (plotHeight / GRID_LINES) * i;
              const tripValue = maxTrips - (maxTrips / GRID_LINES) * i;
              const moneyValue = maxMoney - (maxMoney / GRID_LINES) * i;
              return (
                <G key={`grid-${i}`}>
                  <Line
                    x1={padLeft}
                    y1={y}
                    x2={padLeft + plotWidth}
                    y2={y}
                    stroke={palette.border}
                    strokeWidth={1}
                  />
                  {/* Each axis is tinted to the series it measures, which is the
                      only thing stopping a reader using the wrong scale. */}
                  <SvgText
                    x={padLeft - 6}
                    y={y + 4}
                    fontSize={10}
                    fill={fleetColors.own}
                    textAnchor="end">
                    {formatCount(Math.round(tripValue))}
                  </SvgText>
                  <SvgText
                    x={padLeft + plotWidth + 6}
                    y={y + 4}
                    fontSize={10}
                    fill={fleetColors.hired}
                    textAnchor="start">
                    {formatMoneyCompact(Math.round(moneyValue) as Paise)}
                  </SvgText>
                </G>
              );
            })}

            {data.map((point, index) => {
              const centre = slotCentre(index);
              const ownX = centre - barWidth - barGap / 2;
              const hiredX = centre + barGap / 2;
              return (
                <G key={`bars-${point.label}-${index}`}>
                  <Rect
                    x={ownX}
                    y={tripY(point.ownTrips)}
                    width={barWidth}
                    height={Math.max(0, padTop + plotHeight - tripY(point.ownTrips))}
                    fill={fleetColors.own}
                    rx={3}
                  />
                  <Rect
                    x={hiredX}
                    y={tripY(point.hiredTrips)}
                    width={barWidth}
                    height={Math.max(0, padTop + plotHeight - tripY(point.hiredTrips))}
                    fill={fleetColors.hired}
                    rx={3}
                  />
                  <SvgText
                    x={padLeft + slot * index + slot / 2}
                    y={height - 8}
                    fontSize={10}
                    fill={palette.textSecondary}
                    textAnchor="middle">
                    {point.label}
                  </SvgText>
                </G>
              );
            })}

            {/* Lines last, so money always sits above the bars it is compared with. */}
            <Polyline points={hiredLine} fill="none" stroke={fleetColors.hired} strokeWidth={2} />
            <Polyline points={ownLine} fill="none" stroke={fleetColors.own} strokeWidth={2} />

            {data.map((point, index) => (
              <G key={`dots-${point.label}-${index}`}>
                {/* White centre so a dot stays visible where a line crosses a bar. */}
                <Circle
                  cx={slotCentre(index)}
                  cy={moneyY(point.hiredMoney)}
                  r={3.5}
                  fill={palette.surface}
                  stroke={fleetColors.hired}
                  strokeWidth={2}
                />
                <Circle
                  cx={slotCentre(index)}
                  cy={moneyY(point.ownMoney)}
                  r={3.5}
                  fill={palette.surface}
                  stroke={fleetColors.own}
                  strokeWidth={2}
                />
              </G>
            ))}
          </Svg>
        ) : (
          <View style={{ height }} />
        )}
      </View>

      <View style={styles.axisRow}>
        <AppText variant="caption" style={{ color: fleetColors.own }}>
          Left · trips
        </AppText>
        <AppText variant="caption" style={{ color: fleetColors.hired }}>
          Right · money
        </AppText>
      </View>
    </View>
  );
}

function LegendKey({ color, label, shape }: { color: string; label: string; shape: 'bar' | 'line' }) {
  return (
    <View style={styles.legendKey}>
      {/* The swatch says which MARK to look for, not just which colour: own and
          hired each appear twice, once as a bar and once as a line. */}
      <View
        style={
          shape === 'bar'
            ? [styles.legendBar, { backgroundColor: color }]
            : [styles.legendLine, { backgroundColor: color }]
        }
      />
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginBottom: spacing.xs },
  legendKey: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  legendBar: { width: 10, height: 10, borderRadius: radius.sm / 2 },
  legendLine: { width: 14, height: 3, borderRadius: 2 },
  axisRow: { flexDirection: 'row', justifyContent: 'space-between' },
});
