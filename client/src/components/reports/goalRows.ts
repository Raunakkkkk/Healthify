import { formatGrams, formatKcal, type SeriesKey } from "@/components/charts/chartTheme";
import type { GoalComparison, MacroTotals } from "@/types";

export type { GoalComparison };

export interface GoalRow {
  key: keyof MacroTotals;
  label: string;
  series: SeriesKey;
  actual: number;
  target: number;
  /** Actual as a share of target. 100 means exactly on target. */
  percent: number;
  format: (value: number) => string;
}

const MEASURES: Array<{ key: keyof MacroTotals; label: string; series: SeriesKey }> = [
  { key: "calories", label: "Calories", series: "calories" },
  { key: "proteinG", label: "Protein", series: "protein" },
  { key: "carbsG", label: "Carbs", series: "carbs" },
  { key: "fatG", label: "Fat", series: "fat" },
];

/**
 * Shared by the goal chart and the per-day table, so "percent of target" is
 * computed once and the two views cannot disagree about what a number means.
 *
 * A target of zero yields zero rather than `Infinity`: the API only omits a
 * target by returning `null` for the whole range, so a zero here is a goal
 * genuinely set to nothing, and "0% of a target of 0" is the least wrong
 * reading available.
 */
/**
 * Where the percentage axis ends.
 *
 * Headroom past the longest bar so a 130% overshoot is not clipped flush to the
 * frame — but never below 110%, or a range where everything sits under target
 * puts the 100% rule hard against the right edge.
 *
 * Rounded up to a multiple of ten because the domain maximum is drawn as a tick
 * label. `110 * 1.08` is 118.80000000000001 in binary floating point, and that
 * is exactly what the axis rendered.
 */
export function goalAxisUpperBound(rows: GoalRow[]): number {
  const withHeadroom = Math.max(110, ...rows.map((row) => row.percent)) * 1.08;
  return Math.ceil(withHeadroom / 10) * 10;
}

export function buildGoalRows(actuals: MacroTotals, targets: MacroTotals): GoalRow[] {
  return MEASURES.map((measure) => {
    const actual = actuals[measure.key];
    const target = targets[measure.key];

    return {
      ...measure,
      actual,
      target,
      percent: target === 0 ? 0 : (actual / target) * 100,
      format: measure.key === "calories" ? formatKcal : formatGrams,
    };
  });
}
