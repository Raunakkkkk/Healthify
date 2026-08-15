import { useId } from "react";
import {
  Area,
  ComposedChart,
  CartesianGrid,
  Dot,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { LineChart as LineChartIcon } from "lucide-react";
import ChartCard from "@/components/charts/ChartCard";
import ChartEmpty from "@/components/charts/ChartEmpty";
import ChartLegend from "@/components/charts/ChartLegend";
import { tooltipRenderer } from "@/components/charts/tooltipRenderer";
import {
  SERIES,
  formatKcal,
  formatKcalTick,
  gridProps,
  xAxisProps,
  yAxisProps,
} from "@/components/charts/chartTheme";
import { dayLabelStyleFor, formatDayLabel, formatFullDay } from "@/lib/reportDates";
import type { CalorieTrendPoint } from "@/types";

interface Props {
  data: CalorieTrendPoint[];
}

interface Point extends CalorieTrendPoint {
  day: string;
  /** Difference from that day's own target, or null where none applied. */
  delta: number | null;
}

const renderTooltip = tooltipRenderer<Point>({
  title: (point) => formatFullDay(point.date),
  row: (entry, point) => {
    if (entry.dataKey === "calories") {
      return { label: "Eaten", color: SERIES.calories.color, value: formatKcal(entry.value) };
    }
    if (entry.dataKey === "calorieTarget") {
      return { label: "Target", color: SERIES.target.color, value: formatKcal(entry.value) };
    }
    // `area` is the same numbers as `calories`, drawn only for the fill — a
    // second identical row would be noise.
    void point;
    return null;
  },
  footer: (point) => {
    if (point.delta === null)
      return `${point.entryCount} ${point.entryCount === 1 ? "entry" : "entries"}`;
    const over = point.delta > 0;
    return `${formatKcal(Math.abs(point.delta))} ${over ? "over" : "under"} target`;
  },
});

export default function CalorieTrendChart({ data }: Props) {
  // Gradient ids must be unique per mounted chart. Two instances sharing an id
  // would both resolve to whichever mounted first — which is how the dashboard
  // and reports charts would end up with one theme's fill.
  const gradientId = useId();

  const style = dayLabelStyleFor(data.length);
  const points: Point[] = data.map((point) => ({
    ...point,
    day: formatDayLabel(point.date, style),
    delta: point.calorieTarget === null ? null : point.calories - point.calorieTarget,
  }));

  const hasTarget = data.some((point) => point.calorieTarget !== null);
  const loggedDays = data.filter((point) => point.entryCount > 0);

  /*
    The mean is over days that actually have entries, not over the range.

    Including untouched days would drag the average toward zero and quietly
    turn "your average intake" into "your average intake assuming you fasted on
    the days you forgot to log", which is a different and much less useful
    number — and one a user would read as the first.
  */
  const average =
    loggedDays.length === 0
      ? null
      : loggedDays.reduce((sum, point) => sum + point.calories, 0) / loggedDays.length;

  const legend = [
    { label: "Calories eaten", color: SERIES.calories.color },
    ...(hasTarget ? [{ label: "Daily target", color: SERIES.target.color, dashed: true }] : []),
    ...(average === null ? [] : [{ label: "Average", color: SERIES.over.color, dashed: true }]),
  ];

  return (
    <ChartCard
      title="Calorie trend"
      description={
        average === null
          ? "Daily intake across the selected range"
          : `Averaging ${formatKcal(average)} on the ${loggedDays.length} ${loggedDays.length === 1 ? "day" : "days"} you logged`
      }
      legend={<ChartLegend items={legend} />}
      empty={
        data.length === 0 ? (
          <ChartEmpty
            icon={LineChartIcon}
            title="No days in this range"
            hint="Pick a wider range to see your intake over time."
          />
        ) : undefined
      }
      table={{
        caption: "Daily calories against the target in force on each day",
        columns: ["Day", "Calories eaten", "Target", "Entries"],
        rows: points.map((point) => ({
          key: point.date,
          header: formatFullDay(point.date),
          cells: [
            formatKcal(point.calories),
            point.calorieTarget === null ? "No target set" : formatKcal(point.calorieTarget),
            String(point.entryCount),
          ],
        })),
      }}
    >
      <div className="h-60 sm:h-72">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={points} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={SERIES.calories.color} stopOpacity={0.35} />
                <stop offset="100%" stopColor={SERIES.calories.color} stopOpacity={0.02} />
              </linearGradient>
            </defs>

            <CartesianGrid {...gridProps} />
            <XAxis dataKey="day" {...xAxisProps} />
            <YAxis {...yAxisProps} tickFormatter={formatKcalTick} />

            <Tooltip
              content={renderTooltip}
              cursor={{ stroke: SERIES.target.color, strokeDasharray: "3 3" }}
            />

            {average !== null && (
              <ReferenceLine
                y={average}
                stroke={SERIES.over.color}
                strokeDasharray="2 4"
                strokeWidth={1.5}
              />
            )}

            <Area
              type="monotone"
              dataKey="calories"
              stroke="none"
              fill={`url(#${gradientId})`}
              // The fill is decoration under the line; letting it own a tooltip
              // entry would report every value twice.
              tooltipType="none"
              isAnimationActive={false}
            />

            {hasTarget && (
              /*
                Stepped, not straight. The API resolves the goal in force on each
                individual day, so a target that changed mid-range must change at
                the day it changed — interpolating between two targets draws a
                number that was never anyone's goal.

                `connectNulls={false}` leaves a gap on days no goal covered,
                which is the honest rendering of "there was no target" as
                distinct from "the target was zero".
              */
              <Line
                type="stepAfter"
                dataKey="calorieTarget"
                stroke={SERIES.target.color}
                strokeWidth={1.5}
                strokeDasharray="5 4"
                dot={false}
                connectNulls={false}
                isAnimationActive={false}
              />
            )}

            <Line
              type="monotone"
              dataKey="calories"
              stroke={SERIES.calories.color}
              strokeWidth={2.5}
              activeDot={{ r: 5, strokeWidth: 2, stroke: "hsl(var(--card))" }}
              dot={<TrendDot />}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

interface DotProps {
  cx?: number;
  cy?: number;
  payload?: Point;
}

/**
 * A dot per day, coloured by whether that day beat its own target.
 *
 * This is the one piece of information the reader wants that a single-colour
 * line cannot carry: with a stepped target the eye cannot reliably judge which
 * side of it a point sits on, especially where the target changes. Days with no
 * entries draw nothing — a marker at zero would look like a logged fast.
 */
function TrendDot({ cx, cy, payload }: DotProps) {
  if (cx === undefined || cy === undefined || payload === undefined) return null;
  if (payload.entryCount === 0) return null;

  const over = payload.delta !== null && payload.delta > 0;

  return (
    <Dot
      cx={cx}
      cy={cy}
      r={3.5}
      fill={over ? SERIES.over.color : SERIES.calories.color}
      stroke="hsl(var(--card))"
      strokeWidth={1.5}
    />
  );
}
