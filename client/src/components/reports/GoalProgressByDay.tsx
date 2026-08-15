import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { dayLabelStyleFor, formatDayLabel, formatFullDay } from "@/lib/reportDates";
import type { GoalComparison as GoalComparisonData } from "@/types";

interface Props {
  data: GoalComparisonData | undefined;
}

/**
 * Day-by-day intake against the target that applied on that day.
 *
 * The averages chart answers "how am I doing overall"; this answers "which days
 * went wrong", which is the question a daily tracker exists to answer. Each row
 * uses its own `target`, resolved server-side per day, so a range spanning a
 * goal change compares each day against the goal really in force — not against
 * whichever goal happens to be active today.
 *
 * A table with a bar in it, rather than a chart: thirty rows of four numbers is
 * a lookup task, and a chart makes lookup harder. The bar is there so the shape
 * of a bad week is visible while scrolling, which the numbers alone do not give.
 */
export default function GoalProgressByDay({ data }: Props) {
  if (data === undefined || data.daily.length === 0) return null;

  const style = dayLabelStyleFor(data.daily.length);

  return (
    <Card>
      <CardHeader className="pb-3">
        <h3 className="font-display text-base font-semibold leading-tight">Day by day</h3>
        <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
          Each day against the target in force on that day.
        </p>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="max-h-[26rem] overflow-y-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">
              Daily calorie intake compared with the calorie target for each day
            </caption>
            <thead className="sticky top-0 z-10 bg-card">
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="pb-2 font-medium">
                  Day
                </th>
                {/* Presentational: the numbers either side say everything the
                    bar does, so naming it would add a column of noise. */}
                <th className="hidden pb-2 sm:table-cell" aria-hidden />
                <th scope="col" className="pb-2 text-right font-medium">
                  Actual
                </th>
                <th scope="col" className="pb-2 text-right font-medium">
                  Target
                </th>
                <th scope="col" className="pb-2 text-right font-medium">
                  Diff
                </th>
              </tr>
            </thead>
            <tbody>
              {data.daily.map((row) => {
                const actual = row.actual.calories;
                const target = row.target?.calories ?? null;
                const difference = target === null ? null : actual - target;

                return (
                  <tr key={row.date} className="border-b last:border-0 hover:bg-muted/40">
                    <th
                      scope="row"
                      className="whitespace-nowrap py-2 pr-2 text-left font-normal"
                      title={formatFullDay(row.date)}
                    >
                      {formatDayLabel(row.date, style)}
                    </th>
                    <td className="hidden w-full py-2 pr-3 sm:table-cell">
                      <DayBar actual={actual} target={target} />
                    </td>
                    <td className="whitespace-nowrap py-2 text-right tabular-nums">
                      {Math.round(actual)}
                    </td>
                    <td className="whitespace-nowrap py-2 pl-3 text-right tabular-nums text-muted-foreground">
                      {/* An em dash, not a zero — no goal covered this day. */}
                      {target === null ? "—" : Math.round(target)}
                    </td>
                    <td
                      className={
                        difference === null
                          ? "whitespace-nowrap py-2 pl-3 text-right tabular-nums text-muted-foreground"
                          : difference > 0
                            ? "whitespace-nowrap py-2 pl-3 text-right font-medium tabular-nums text-chart-over"
                            : "whitespace-nowrap py-2 pl-3 text-right font-medium tabular-nums text-chart-calories"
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

/**
 * A bullet bar: filled to the day's intake, with a tick at the target.
 *
 * The track is scaled so the target sits at two thirds of the width regardless
 * of its value, which keeps every tick in a column the eye can follow down the
 * table — and leaves half as much again of headroom before an overshoot clips.
 */
function DayBar({ actual, target }: { actual: number; target: number | null }) {
  if (target === null || target <= 0) {
    return <div className="h-1.5 rounded-full bg-muted" aria-hidden />;
  }

  const scale = target * 1.5;
  const width = Math.min((actual / scale) * 100, 100);
  const over = actual > target;

  return (
    <div className="relative h-1.5 w-full min-w-16 rounded-full bg-muted" aria-hidden>
      <div
        className={
          over ? "h-full rounded-full bg-chart-over" : "h-full rounded-full bg-chart-calories"
        }
        style={{ width: `${width}%` }}
      />
      <span
        className="absolute top-1/2 h-3 w-px -translate-y-1/2 bg-chart-target"
        style={{ left: `${(target / scale) * 100}%` }}
      />
    </div>
  );
}
