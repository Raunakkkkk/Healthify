import { useId } from "react";
import {
  Area,
  AreaChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { tooltipRenderer } from "@/components/charts/tooltipRenderer";
import { SERIES, formatKcal } from "@/components/charts/chartTheme";
import { formatDayLabel, formatFullDay } from "@/lib/reportDates";
import type { CalorieTrendPoint } from "@/types";

interface Props {
  data: CalorieTrendPoint[];
  /** Explicitly `| undefined` so callers may pass an unresolved goal through. */
  calorieTarget?: number | undefined;
}

interface Point extends CalorieTrendPoint {
  day: string;
}

const renderTooltip = tooltipRenderer<Point>({
  title: (point) => formatFullDay(point.date),
  row: (entry) => ({
    label: "Eaten",
    color: SERIES.calories.color,
    value: formatKcal(entry.value),
  }),
  footer: (point) =>
    point.entryCount === 0
      ? "Nothing logged"
      : `${point.entryCount} ${point.entryCount === 1 ? "entry" : "entries"}`,
});

/**
 * The dashboard's week at a glance.
 *
 * Deliberately sparser than the reports chart: no gridlines, no Y axis, no
 * legend. This one answers "roughly how has the week gone" in the second of
 * attention a dashboard tile gets — the reports page is where the same data is
 * read carefully.
 *
 * The accessible reading of these numbers lives on the reports page, which is
 * linked from the tile; duplicating a hidden table in every dashboard card
 * would make the page's screen-reader order worse, not better.
 */
export default function WeeklySparkline({ data, calorieTarget }: Props) {
  const gradientId = useId();

  const points: Point[] = data.map((point) => ({
    ...point,
    day: formatDayLabel(point.date, "weekday"),
  }));

  const hasTarget = calorieTarget !== undefined && calorieTarget > 0;

  return (
    <div className="h-44 w-full sm:h-48">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={points} margin={{ top: 12, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={SERIES.calories.color} stopOpacity={0.4} />
              <stop offset="100%" stopColor={SERIES.calories.color} stopOpacity={0.02} />
            </linearGradient>
          </defs>

          <XAxis
            dataKey="day"
            stroke="hsl(var(--muted-foreground))"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            dy={4}
          />
          {/* Headroom above the peak so the line never touches the top edge,
              which reads as clipping rather than as a maximum. */}
          <YAxis
            hide
            domain={[
              0,
              (max: number) => Math.max(max * 1.15, hasTarget ? calorieTarget * 1.15 : 0),
            ]}
          />

          <Tooltip
            content={renderTooltip}
            cursor={{ stroke: SERIES.target.color, strokeDasharray: "3 3" }}
          />

          {hasTarget && (
            /* Muted, not red. A target is a reference line, and colouring it as
               an error implies that being near it is a problem. */
            <ReferenceLine
              y={calorieTarget}
              stroke={SERIES.target.color}
              strokeDasharray="4 4"
              label={{
                value: "Target",
                position: "insideTopRight",
                fontSize: 10,
                fill: "hsl(var(--muted-foreground))",
              }}
            />
          )}

          <Area
            type="monotone"
            dataKey="calories"
            stroke={SERIES.calories.color}
            strokeWidth={2.5}
            fill={`url(#${gradientId})`}
            activeDot={{ r: 5, strokeWidth: 2, stroke: "hsl(var(--card))" }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
