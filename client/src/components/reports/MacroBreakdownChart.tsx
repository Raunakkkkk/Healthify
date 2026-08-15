import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { dayLabelStyleFor, formatDayLabel, formatFullDay } from "@/lib/reportDates";
import type { DailyTotals } from "@/types";

interface Props {
  data: DailyTotals[];
}

export default function MacroBreakdownChart({ data }: Props) {
  const style = dayLabelStyleFor(data.length);
  const formatted = data.map((day) => ({
    ...day,
    day: formatDayLabel(day.date, style),
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Macro Breakdown</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-56 sm:h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={formatted} margin={{ top: 5, right: 10, left: -10, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis
                dataKey="day"
                tick={{ fontSize: 10 }}
                stroke="hsl(var(--muted-foreground))"
                interval="preserveStartEnd"
                minTickGap={16}
              />
              <YAxis
                tick={{ fontSize: 10 }}
                stroke="hsl(var(--muted-foreground))"
                unit="g"
                width={45}
              />
              <Tooltip
                contentStyle={{
                  background: "hsl(var(--card))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: "8px",
                  fontSize: "12px",
                }}
                labelFormatter={(_label, payload) => {
                  const point = payload?.[0]?.payload as DailyTotals | undefined;
                  return point === undefined ? "" : formatFullDay(point.date);
                }}
                formatter={(value, name) => [
                  `${Math.round(typeof value === "number" ? value : 0)} g`,
                  name,
                ]}
              />
              <Legend />
              <Bar dataKey="proteinG" name="Protein" fill="#3b82f6" radius={[2, 2, 0, 0]} />
              <Bar dataKey="carbsG" name="Carbs" fill="#f59e0b" radius={[2, 2, 0, 0]} />
              <Bar dataKey="fatG" name="Fat" fill="#ef4444" radius={[2, 2, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
