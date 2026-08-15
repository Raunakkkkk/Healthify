import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3 } from "lucide-react";
import ChartCard from "@/components/charts/ChartCard";
import ChartEmpty from "@/components/charts/ChartEmpty";
import ChartLegend from "@/components/charts/ChartLegend";
import { tooltipRenderer } from "@/components/charts/tooltipRenderer";
import {
  SERIES,
  formatGrams,
  formatPercent,
  gridProps,
  xAxisProps,
  yAxisProps,
} from "@/components/charts/chartTheme";
import { dayLabelStyleFor, formatDayLabel, formatFullDay } from "@/lib/reportDates";
import type { DailyTotals } from "@/types";

/**
 * Atwater factors — the energy each macronutrient actually carries.
 *
 * These are why the split has to be computed rather than taken from the gram
 * figures directly: 30 g of fat and 30 g of carbohydrate are the same bar
 * height by mass and nearly *double* the energy on one side. A 100%-stacked
 * chart of grams would therefore claim a balanced diet for one that takes most
 * of its calories from fat, which is the exact question this view is asked.
 */
const KCAL_PER_GRAM = { protein: 4, carbs: 4, fat: 9 } as const;

type Mode = "grams" | "split";

interface Props {
  data: DailyTotals[];
}

interface Point extends DailyTotals {
  day: string;
  proteinPct: number;
  carbsPct: number;
  fatPct: number;
  macroKcal: number;
}

function toPoints(data: DailyTotals[], style: ReturnType<typeof dayLabelStyleFor>): Point[] {
  return data.map((row) => {
    const proteinKcal = row.proteinG * KCAL_PER_GRAM.protein;
    const carbsKcal = row.carbsG * KCAL_PER_GRAM.carbs;
    const fatKcal = row.fatG * KCAL_PER_GRAM.fat;
    const macroKcal = proteinKcal + carbsKcal + fatKcal;

    // A day with no macros logged has no split. Zeros here rather than NaN, and
    // the bar renders as nothing — which is correct, there is nothing to split.
    const share = (value: number) => (macroKcal === 0 ? 0 : (value / macroKcal) * 100);

    return {
      ...row,
      day: formatDayLabel(row.date, style),
      proteinPct: share(proteinKcal),
      carbsPct: share(carbsKcal),
      fatPct: share(fatKcal),
      macroKcal,
    };
  });
}

const MACROS = [
  { key: "protein", label: "Protein", gramsKey: "proteinG", pctKey: "proteinPct" },
  { key: "carbs", label: "Carbs", gramsKey: "carbsG", pctKey: "carbsPct" },
  { key: "fat", label: "Fat", gramsKey: "fatG", pctKey: "fatPct" },
] as const;

function makeTooltip(mode: Mode) {
  return tooltipRenderer<Point>({
    title: (point) => formatFullDay(point.date),
    row: (entry) => {
      const macro = MACROS.find(
        (candidate) => candidate.gramsKey === entry.dataKey || candidate.pctKey === entry.dataKey,
      );
      if (macro === undefined) return null;
      return {
        label: macro.label,
        color: SERIES[macro.key].color,
        value: mode === "grams" ? formatGrams(entry.value) : formatPercent(entry.value),
      };
    },
    footer: (point) =>
      mode === "grams"
        ? undefined
        : `${Math.round(point.macroKcal)} kcal from macros${point.entryCount === 0 ? "" : ` · ${point.entryCount} ${point.entryCount === 1 ? "entry" : "entries"}`}`,
  });
}

export default function MacroBreakdownChart({ data }: Props) {
  const [mode, setMode] = useState<Mode>("grams");

  const style = dayLabelStyleFor(data.length);
  const points = toPoints(data, style);
  const hasMacros = points.some((point) => point.macroKcal > 0);

  return (
    <ChartCard
      title="Macro breakdown"
      description={
        mode === "grams"
          ? "Grams of each macronutrient per day"
          : "Share of each day's energy, using 4/4/9 kcal per gram"
      }
      controls={<ModeToggle mode={mode} onChange={setMode} />}
      legend={
        <ChartLegend
          items={MACROS.map((macro) => ({ label: macro.label, color: SERIES[macro.key].color }))}
        />
      }
      empty={
        hasMacros ? undefined : (
          <ChartEmpty
            icon={BarChart3}
            title="No macros logged yet"
            hint="Log a meal with protein, carbs or fat and the breakdown appears here."
          />
        )
      }
      table={{
        caption:
          mode === "grams"
            ? "Grams of protein, carbohydrate and fat per day"
            : "Percentage of each day's energy from protein, carbohydrate and fat",
        columns: ["Day", "Protein", "Carbs", "Fat"],
        rows: points.map((point) => ({
          key: point.date,
          header: formatFullDay(point.date),
          cells:
            mode === "grams"
              ? [formatGrams(point.proteinG), formatGrams(point.carbsG), formatGrams(point.fatG)]
              : [
                  formatPercent(point.proteinPct),
                  formatPercent(point.carbsPct),
                  formatPercent(point.fatPct),
                ],
        })),
      }}
    >
      <div className="h-60 sm:h-72">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={points} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} barGap={2}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="day" {...xAxisProps} />
            <YAxis
              {...yAxisProps}
              unit={mode === "grams" ? "g" : "%"}
              // A share is always out of 100, so the axis is fixed. Letting it
              // auto-scale would redraw the gridlines on every range change and
              // make two days impossible to compare by eye. Spread rather than
              // passed as `undefined`, which `exactOptionalPropertyTypes`
              // distinguishes from absent.
              {...(mode === "split" ? { domain: [0, 100] as [number, number] } : {})}
            />
            <Tooltip content={makeTooltip(mode)} cursor={{ fill: "hsl(var(--muted) / 0.5)" }} />

            {MACROS.map((macro, index) => (
              <Bar
                key={macro.key}
                dataKey={mode === "grams" ? macro.gramsKey : macro.pctKey}
                // Grouped for grams so absolute amounts can be compared across
                // macros; stacked for the split, because the point of a share
                // is that the three sum to the whole.
                {...(mode === "split" ? { stackId: "macros" } : {})}
                fill={SERIES[macro.key].color}
                radius={
                  mode === "split"
                    ? index === MACROS.length - 1
                      ? [3, 3, 0, 0]
                      : [0, 0, 0, 0]
                    : [3, 3, 0, 0]
                }
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

function ModeToggle({ mode, onChange }: { mode: Mode; onChange: (next: Mode) => void }) {
  const options: Array<{ value: Mode; label: string }> = [
    { value: "grams", label: "Grams" },
    { value: "split", label: "% split" },
  ];

  return (
    <div
      role="radiogroup"
      aria-label="Macro chart units"
      className="inline-flex rounded-lg border bg-muted/40 p-0.5"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={mode === option.value}
          onClick={() => onChange(option.value)}
          className={
            mode === option.value
              ? "rounded-[6px] bg-card px-2.5 py-1 text-xs font-medium shadow-sm"
              : "rounded-[6px] px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          }
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
