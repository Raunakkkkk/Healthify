import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDayLabel, dayLabelStyleFor } from "@/lib/reportDates";
import type { GoalComparison as GoalComparisonData } from "@/types";

interface Props {
  data: GoalComparisonData | undefined;
}

/**
 * Day-by-day intake against the target that applied on that day.
 *
 * The averages chart answers "how am I doing overall"; this answers "which days
 * went wrong", which is the question a daily tracker actually exists to answer.
 *
 * Each row uses its own `target`, resolved server-side per day, so a range that
 * spans a goal change compares each day against the goal that was really in
 * force — not against whichever goal happens to be active today.
 */
export default function GoalProgressByDay({ data }: Props) {
  if (data === undefined || data.daily.length === 0) {
    return null;
  }

  const style = dayLabelStyleFor(data.daily.length);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Day by day</CardTitle>
        <p className="text-sm text-muted-foreground">
          Each day against the target in force on that day.
        </p>
      </CardHeader>
      <CardContent>
        <div className="max-h-96 overflow-y-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">
              Daily calorie intake compared with the calorie target for each day
            </caption>
            <thead className="sticky top-0 bg-card">
              <tr className="border-b text-left text-muted-foreground">
                <th scope="col" className="pb-2 font-medium">
                  Day
                </th>
                <th scope="col" className="pb-2 text-right font-medium">
                  Actual
                </th>
                <th scope="col" className="pb-2 text-right font-medium">
                  Target
                </th>
                <th scope="col" className="pb-2 text-right font-medium">
                  Difference
                </th>
              </tr>
            </thead>
            <tbody>
              {data.daily.map((row) => {
                const target = row.target?.calories ?? null;
                const difference = target === null ? null : row.actual.calories - target;

                return (
                  <tr key={row.date} className="border-b last:border-0">
                    <th scope="row" className="py-2 text-left font-normal">
                      {formatDayLabel(row.date, style)}
                    </th>
                    <td className="py-2 text-right tabular-nums">
                      {Math.round(row.actual.calories)}
                    </td>
                    <td className="py-2 text-right tabular-nums text-muted-foreground">
                      {/* An em dash, not a zero — no goal covered this day. */}
                      {target === null ? "—" : Math.round(target)}
                    </td>
                    <td
                      className={
                        difference === null
                          ? "py-2 text-right tabular-nums text-muted-foreground"
                          : difference > 0
                            ? "py-2 text-right tabular-nums text-amber-600 dark:text-amber-500"
                            : "py-2 text-right tabular-nums text-emerald-600 dark:text-emerald-500"
                      }
                    >
                      {difference === null
                        ? "—"
                        : `${difference > 0 ? "+" : ""}${Math.round(difference)}`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
