/**
 * One definition of what a chart in this app looks like.
 *
 * Before this module the four charts each carried their own copy of the axis
 * config, their own inline tooltip style, and — worse — their own hard-coded
 * hex colours. `#3b82f6` appeared in three files meaning "protein" and in none
 * of them was that written down, so the dark theme rendered a palette tuned for
 * white paper and nothing could be restyled without finding every copy.
 *
 * Colours are CSS custom properties rather than resolved values. Recharts
 * writes them straight into SVG `fill`/`stroke` attributes, where `var()`
 * resolves against the live cascade — so a chart re-colours on a theme switch
 * without re-rendering, and without this module knowing a theme exists.
 */

export const SERIES = {
  calories: { color: "hsl(var(--chart-calories))", label: "Calories", unit: "kcal" },
  protein: { color: "hsl(var(--chart-protein))", label: "Protein", unit: "g" },
  carbs: { color: "hsl(var(--chart-carbs))", label: "Carbs", unit: "g" },
  fat: { color: "hsl(var(--chart-fat))", label: "Fat", unit: "g" },
  target: { color: "hsl(var(--chart-target))", label: "Target", unit: "" },
  over: { color: "hsl(var(--chart-over))", label: "Over target", unit: "" },
} as const;

export type SeriesKey = keyof typeof SERIES;

export const GRID = "hsl(var(--chart-grid))";
export const AXIS = "hsl(var(--muted-foreground))";

/**
 * Axis defaults.
 *
 * `tickLine`/`axisLine` off because the gridlines already carry the scale, and
 * two sets of rules competing for the same job is the most common way a chart
 * ends up looking busy. `dy` nudges labels off the plot area.
 */
export const xAxisProps = {
  stroke: AXIS,
  tickLine: false,
  axisLine: false,
  tick: { fontSize: 11, fill: AXIS },
  dy: 4,
  interval: "preserveStartEnd",
  minTickGap: 16,
} as const;

export const yAxisProps = {
  stroke: AXIS,
  tickLine: false,
  axisLine: false,
  tick: { fontSize: 11, fill: AXIS },
  width: 44,
} as const;

export const gridProps = {
  stroke: GRID,
  strokeDasharray: "3 3",
  // Only horizontal rules. Vertical ones add ink without helping anyone read a
  // value off a time axis, where the category labels already mark the columns.
  vertical: false,
} as const;

const compact = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

export function formatKcal(value: number): string {
  return `${compact.format(Math.round(value))} kcal`;
}

export function formatGrams(value: number): string {
  return `${oneDecimal.format(value)} g`;
}

export function formatPercent(value: number): string {
  return `${Math.round(value)}%`;
}

/**
 * Axis ticks for calories, shortened past a thousand.
 *
 * A four-digit tick label forces the Y axis wider on a phone, which eats the
 * plot area the chart exists to show. `2.4k` costs one digit of precision on a
 * gridline that is a reference, not a readout — the tooltip has the exact value.
 */
export function formatKcalTick(value: number): string {
  if (value >= 1000) return `${oneDecimal.format(value / 1000)}k`;
  return compact.format(value);
}
