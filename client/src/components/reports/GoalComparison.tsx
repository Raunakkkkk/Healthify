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
import type { GoalComparison as GoalComparisonData } from "@/types";

interface Props {
  data: GoalComparisonData | undefined;
}

export default function GoalComparison({ data }: Props) {
  // `targets` is null when no goal covered any day in the range — a different
  // situation from "the request failed", and it deserves a guiding message
  // rather than a chart of zeros.
  if (data === undefined || data.targets === null) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Goal vs actual</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            No goal was set for this period. Set one to compare your intake against a target.
          </p>
        </CardContent>
      </Card>
    );
  }

  const { averages, targets } = data;
  const comparison = [
    { name: "Calories", actual: averages.calories, target: targets.calories },
    { name: "Protein", actual: averages.proteinG, target: targets.proteinG },
    { name: "Carbs", actual: averages.carbsG, target: targets.carbsG },
    { name: "Fat", actual: averages.fatG, target: targets.fatG },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Goal vs actual (daily average)</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-56 sm:h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={comparison}
              layout="vertical"
              margin={{ top: 5, right: 10, left: 10, bottom: 5 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis type="number" tick={{ fontSize: 10 }} stroke="hsl(var(--muted-foreground))" />
              <YAxis
                dataKey="name"
                type="category"
                tick={{ fontSize: 10 }}
                stroke="hsl(var(--muted-foreground))"
                width={55}
              />
              <Tooltip
                contentStyle={{
                  background: "hsl(var(--card))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: "8px",
                  fontSize: "12px",
                }}
              />
              <Legend />
              <Bar
                dataKey="target"
                name="Target"
                fill="hsl(var(--muted-foreground))"
                radius={[0, 2, 2, 0]}
              />
              <Bar
                dataKey="actual"
                name="Actual"
                fill="hsl(var(--primary))"
                radius={[0, 2, 2, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
