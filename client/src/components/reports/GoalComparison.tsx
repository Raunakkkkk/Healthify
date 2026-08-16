import {
  Bar,
  BarChart,
  Cell,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Target } from "lucide-react";
import ChartCard from "@/components/charts/ChartCard";
import ChartEmpty from "@/components/charts/ChartEmpty";
import { tooltipRenderer } from "@/components/charts/tooltipRenderer";
import { SERIES, formatPercent, gridProps, xAxisProps } from "@/components/charts/chartTheme";
import { buildGoalRows, goalAxisUpperBound, type GoalRow } from "./goalRows";
import type { GoalComparison as GoalComparisonData } from "@/types";

interface Props {
  data: GoalComparisonData | undefined;
}

const renderTooltip = tooltipRenderer<GoalRow>({
  title: (row) => row.label,
  row: (_entry, row) => ({
    label: "Daily average",
    color: SERIES[row.series].color,
    value: `${row.format(row.actual)} of ${row.format(row.target)}`,
  }),
  footer: (row) => `${formatPercent(row.percent)} of target`,
});

/**
 * Goal versus actual, plotted as a percentage of target rather than raw amounts.
 *
 * The obvious chart — actual and target side by side in their own units — puts
 * a 2400 kcal bar and a 70 g fat bar on one shared axis, where fat occupies
 * about three percent of the width and its comparison is unreadable. Every
 * macro is crushed by the one figure that dominates the scale.
 *
 * Normalising to "percent of target" gives all four rows the same axis and the
 * same meaning: the 100% rule is the goal, and distance from it is the finding.
 * The raw figures are not lost — they are listed under the plot and read out in
 * full by the tooltip and the accessible table.
 */
export default function GoalComparison({ data }: Props) {
  // `targets` is null when no goal covered any day in the range — a different
  // situation from a failed request, and it deserves a next step rather than a
  // chart of zeros.
  if (data === undefined || data.targets === null) {
    return (
      <ChartCard
        title="Goal vs actual"
        description="Daily averages measured against your targets"
        table={null}
        empty={
          <ChartEmpty
            icon={Target}
            title="No goal set for this period"
            hint="Set targets on the Goals screen and your averages will be measured against them here."
          />
        }
      >
        {null}
      </ChartCard>
    );
  }

  const rows = buildGoalRows(data.averages, data.targets);
  const upper = goalAxisUpperBound(rows);

  return (
    <ChartCard
      title="Goal vs actual"
      description="Daily average as a share of your target"
      table={{
        caption: "Daily average against target for calories and each macronutrient",
        columns: ["Measure", "Daily average", "Target", "Share of target"],
        rows: rows.map((row) => ({
          key: row.key,
          header: row.label,
          cells: [row.format(row.actual), row.format(row.target), formatPercent(row.percent)],
        })),
      }}
    >
      <div className="h-52 sm:h-60">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={rows}
            layout="vertical"
            margin={{ top: 16, right: 12, left: 4, bottom: 0 }}
            barCategoryGap="24%"
          >
            <CartesianGrid {...gridProps} vertical horizontal={false} />
            {/* `tickFormatter` rather than `unit="%"`: the unit prop appends to
                whatever number recharts hands over, so a tick only has to be
                fractional once for the label to run away. Formatting the value
                is the thing that cannot. */}
            <XAxis type="number" domain={[0, upper]} tickFormatter={formatPercent} {...xAxisProps} />
            <YAxis
              type="category"
              dataKey="label"
              width={62}
              stroke="hsl(var(--muted-foreground))"
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            />
            <Tooltip content={renderTooltip} cursor={{ fill: "hsl(var(--muted) / 0.5)" }} />

            <Bar dataKey="percent" radius={[0, 4, 4, 0]} isAnimationActive={false}>
              {rows.map((row) => (
                <Cell key={row.key} fill={SERIES[row.series].color} />
              ))}
            </Bar>

            {/* Declared after the bars so it paints over them: the rule is
                being read exactly where a bar crosses it. */}
            <ReferenceLine
              x={100}
              stroke={SERIES.target.color}
              strokeDasharray="4 4"
              strokeWidth={1.5}
              label={{
                value: "Target",
                position: "top",
                fontSize: 10,
                fill: "hsl(var(--muted-foreground))",
              }}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* The figures the percentage axis abstracts away. Text rather than
          crowded onto the plot, where four 10px labels collide on a phone. */}
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t pt-3 sm:grid-cols-4">
        {rows.map((row) => (
          <div key={row.key} className="min-w-0">
            <dt className="truncate text-[11px] text-muted-foreground">{row.label}</dt>
            <dd className="tabular text-xs font-medium">
              {row.format(row.actual)}
              <span className="font-normal text-muted-foreground"> / {row.format(row.target)}</span>
            </dd>
          </div>
        ))}
      </dl>
    </ChartCard>
  );
}
