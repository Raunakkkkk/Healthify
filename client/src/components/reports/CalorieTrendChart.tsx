import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { dayLabelStyleFor, formatDayLabel, formatFullDay } from "@/lib/reportDates";
import type { CalorieTrendPoint } from "@/types";

interface Props {
  data: CalorieTrendPoint[];
}

export default function CalorieTrendChart({ data }: Props) {
  const style = dayLabelStyleFor(data.length);
  const formatted = data.map((point) => ({
    ...point,
    day: formatDayLabel(point.date, style),
  }));

  /*
    The target is drawn from each point's own `calorieTarget`, not from a single
    flat line at the currently active goal. The API resolves the goal that was
    in force on each specific day, so a goal that changed part-way through the
    range steps at the right place — a flat line would compare the first half of
    the range against a target that did not exist yet.

    A day no goal covered carries `null`, and recharts leaves a gap there rather
    than joining across it, which is the honest rendering: there was no target,
    not a target of zero.
  */
  const hasAnyTarget = data.some((point) => point.calorieTarget !== null);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Calorie trend</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-56 sm:h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={formatted} margin={{ top: 5, right: 10, left: -10, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis
                dataKey="day"
                tick={{ fontSize: 10 }}
                stroke="hsl(var(--muted-foreground))"
                interval="preserveStartEnd"
                minTickGap={16}
              />
              <YAxis tick={{ fontSize: 10 }} stroke="hsl(var(--muted-foreground))" width={40} />
              <Tooltip
                contentStyle={{
                  background: "hsl(var(--card))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: "8px",
                  fontSize: "12px",
                }}
                labelFormatter={(_label, payload) => {
                  const point = payload?.[0]?.payload as CalorieTrendPoint | undefined;
                  return point === undefined ? "" : formatFullDay(point.date);
                }}
                formatter={(value, name) => [
                  `${Math.round(typeof value === "number" ? value : 0)} kcal`,
                  name,
                ]}
              />
              <Legend />
              <Line
                type="monotone"
                dataKey="calories"
                name="Calories"
                stroke="hsl(var(--primary))"
                strokeWidth={2}
                dot={{ r: 3 }}
                activeDot={{ r: 5 }}
              />
              {hasAnyTarget && (
                <Line
                  type="stepAfter"
                  dataKey="calorieTarget"
                  name="Target"
                  stroke="hsl(var(--muted-foreground))"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  dot={false}
                  connectNulls={false}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
