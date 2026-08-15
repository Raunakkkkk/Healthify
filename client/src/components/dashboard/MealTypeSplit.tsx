import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { MEAL_TYPES, MEAL_TYPE_LABELS } from "@healthify/shared";
import { TooltipCard } from "@/components/charts/ChartTooltip";
import { formatKcal, formatPercent } from "@/components/charts/chartTheme";
import type { MacroTotals, MealType } from "@/types";

/**
 * Where today's calories came from.
 *
 * `byMealType` was already in the dashboard response and already being
 * discarded — the same thing Phase 4 found with the goal comparison's `daily`
 * array. The request was being paid for either way.
 *
 * A donut is the right chart here and almost nowhere else: there are exactly
 * four categories, they are mutually exclusive, and they sum to a whole the
 * reader cares about. Everything that makes pie charts a bad default — many
 * slices, comparing angles across charts, tracking change over time — is absent.
 */

/*
  Sequenced through the day rather than picked for contrast: breakfast is the
  lightest, dinner the deepest. The order the slices appear in is the order the
  meals happen, so the ring reads clockwise as a day.
*/
const MEAL_COLOURS: Record<MealType, string> = {
  BREAKFAST: "hsl(var(--chart-carbs))",
  LUNCH: "hsl(var(--chart-calories))",
  DINNER: "hsl(var(--chart-protein))",
  SNACK: "hsl(var(--chart-fat))",
};

interface Slice {
  mealType: MealType;
  label: string;
  calories: number;
  colour: string;
  share: number;
}

export default function MealTypeSplit({
  byMealType,
  total,
}: {
  byMealType: Record<MealType, MacroTotals>;
  total: number;
}) {
  const slices: Slice[] = MEAL_TYPES.map((mealType) => ({
    mealType,
    label: MEAL_TYPE_LABELS[mealType],
    calories: byMealType[mealType]?.calories ?? 0,
    colour: MEAL_COLOURS[mealType],
    share: total === 0 ? 0 : ((byMealType[mealType]?.calories ?? 0) / total) * 100,
  })).filter((slice) => slice.calories > 0);

  if (slices.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        Nothing logged today yet. Your meal split appears here once you do.
      </p>
    );
  }

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:gap-2">
      <div className="relative h-36 w-36 shrink-0" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="calories"
              nameKey="label"
              innerRadius="62%"
              outerRadius="100%"
              paddingAngle={2}
              stroke="hsl(var(--card))"
              strokeWidth={2}
              isAnimationActive={false}
            >
              {slices.map((slice) => (
                <Cell key={slice.mealType} fill={slice.colour} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                const slice = payload?.[0]?.payload as Slice | undefined;
                if (active !== true || slice === undefined) return null;
                return (
                  <TooltipCard
                    title={slice.label}
                    rows={[
                      {
                        key: slice.mealType,
                        label: "Calories",
                        color: slice.colour,
                        value: formatKcal(slice.calories),
                      },
                    ]}
                    footer={`${formatPercent(slice.share)} of today`}
                  />
                );
              }}
            />
          </PieChart>
        </ResponsiveContainer>

        {/* The hole in a donut is free space for the total the slices sum to,
            which is the number the chart is answering "out of what" about. */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="tabular font-display text-lg font-bold leading-none">
            {Math.round(total).toLocaleString()}
          </span>
          <span className="text-[10px] text-muted-foreground">kcal</span>
        </div>
      </div>

      {/* The legend is the accessible reading too: every label, figure and
          share is here as text, so the donut needs no separate table. */}
      <ul className="w-full min-w-0 space-y-1.5">
        {slices.map((slice) => (
          <li key={slice.mealType} className="flex items-center gap-2 text-sm">
            <span
              aria-hidden
              className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
              style={{ background: slice.colour }}
            />
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{slice.label}</span>
            <span className="tabular shrink-0 font-medium">{Math.round(slice.calories)}</span>
            <span className="tabular w-9 shrink-0 text-right text-xs text-muted-foreground">
              {Math.round(slice.share)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
