// src/features/vehicle/chartRange.ts
//
// How far back the fleet chart looks.
//
// Months rather than days, because the chart is grouped by month and a range
// that does not land on a month boundary would draw a misleading part-bar at
// the edge.

export type ChartRange = 3 | 6 | 12;

export const CHART_RANGES: ReadonlyArray<{ value: ChartRange; label: string }> = [
  { value: 3, label: '3M' },
  { value: 6, label: '6M' },
  { value: 12, label: '12M' },
];

/**
 * Six months by default.
 *
 * Three is too few to show a trend — two bars and a line between them is not a
 * shape. Twelve squeezes the bars thin enough on an 800dp tablet that the
 * own/hired pair stops being separable. Six is the widest window that still
 * reads at a glance, and it covers a season.
 */
export const DEFAULT_CHART_RANGE: ChartRange = 6;
