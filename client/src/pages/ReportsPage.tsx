import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useSearchParams } from "react-router-dom";
import { LineChart } from "lucide-react";
import CalorieTrendChart from "@/components/reports/CalorieTrendChart";
import MacroBreakdownChart from "@/components/reports/MacroBreakdownChart";
import MicronutrientTable from "@/components/reports/MicronutrientTable";
import GoalComparison from "@/components/reports/GoalComparison";
import GoalProgressByDay from "@/components/reports/GoalProgressByDay";
import ChartEmpty from "@/components/charts/ChartEmpty";
import ErrorState from "@/components/common/ErrorState";
import {
  useCalorieTrend,
  useGoalComparison,
  useMacroBreakdown,
  useMicronutrients,
} from "@/features/useReports";
import { isoDaysAgo, todayLocalIso } from "@/lib/reportDates";

const RANGE_OPTIONS = [
  { value: "7", label: "Last 7 days" },
  { value: "14", label: "Last 14 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
];

const ALLOWED_RANGES = new Set(RANGE_OPTIONS.map((option) => Number(option.value)));
const DEFAULT_RANGE = 7;

const TABS = [
  { value: "overview", label: "Overview" },
  { value: "macros", label: "Macros" },
  { value: "micros", label: "Micros" },
  { value: "goals", label: "Goals" },
];

export default function ReportsPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  // Validated against the offered options rather than trusted: `?days=99999`
  // in the URL would otherwise ask the API for a range that costs real work.
  const requested = Number(searchParams.get("days"));
  const rangeDays = ALLOWED_RANGES.has(requested) ? requested : DEFAULT_RANGE;

  // Read off the local calendar. `toISOString().slice(0, 10)` would ask for the
  // UTC day, which after 18:30 in Kolkata is already tomorrow.
  const to = todayLocalIso();
  const from = isoDaysAgo(rangeDays - 1);

  const trend = useCalorieTrend(from, to);
  const macros = useMacroBreakdown(from, to);
  const micros = useMicronutrients(from, to);
  const comparison = useGoalComparison(from, to);

  const isPending = trend.isPending || macros.isPending || micros.isPending || comparison.isPending;
  const error = trend.error ?? macros.error ?? micros.error ?? comparison.error;

  const refetchAll = () => {
    void trend.refetch();
    void macros.refetch();
    void micros.refetch();
    void comparison.refetch();
  };

  // The API gap-fills, so every day in the range is present. Days that actually
  // hold entries are what determines whether a trend is meaningful.
  const daysWithData = (trend.data ?? []).filter((point) => point.entryCount > 0).length;
  const hasTrend = daysWithData >= 2;

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight lg:text-3xl">Reports</h1>
          <p className="text-sm text-muted-foreground lg:text-base">Your nutrition over time</p>
        </div>

        <Select
          value={String(rangeDays)}
          onValueChange={(value) =>
            setSearchParams((previous) => {
              const next = new URLSearchParams(previous);
              next.set("days", value);
              return next;
            })
          }
        >
          <SelectTrigger className="w-full sm:w-44" aria-label="Report range">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RANGE_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {error !== null && error !== undefined && (
        <ErrorState error={error} onRetry={refetchAll} compact />
      )}

      {isPending ? (
        <div className="grid gap-5 md:grid-cols-2">
          {[0, 1, 2, 3].map((key) => (
            <Skeleton key={key} className="h-64 sm:h-80" />
          ))}
        </div>
      ) : (
        <Tabs defaultValue="overview" className="w-full">
          {/* Scrolls rather than wraps on a narrow phone: four wrapped tabs
              become two rows and push the charts below the fold. */}
          <div className="-mx-1 overflow-x-auto px-1 pb-1">
            <TabsList className="inline-flex w-auto min-w-full">
              {TABS.map((tab) => (
                <TabsTrigger key={tab.value} value={tab.value} className="flex-1">
                  {tab.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          <TabsContent value="overview" className="mt-4 space-y-5">
            <div className="grid gap-5 lg:grid-cols-2">
              {hasTrend ? (
                <CalorieTrendChart data={trend.data ?? []} />
              ) : (
                /*
                  Fewer than two days of data cannot show a trend, and a
                  one-point line chart implies a flat trajectory the data does
                  not support. The gate is on the *line* chart alone — a bar
                  chart of a single day claims nothing about direction, so the
                  macro breakdown is not hidden behind it.
                */
                <div className="rounded-xl border bg-card p-4">
                  <ChartEmpty
                    icon={LineChart}
                    title="Not enough data to chart a trend"
                    hint={
                      daysWithData === 0
                        ? "Log some meals and your trends will appear here."
                        : "At least two days with entries are needed before a trend means anything."
                    }
                  />
                </div>
              )}
              <GoalComparison data={comparison.data} />
            </div>
          </TabsContent>

          <TabsContent value="macros" className="mt-4">
            <MacroBreakdownChart data={macros.data ?? []} />
          </TabsContent>

          <TabsContent value="micros" className="mt-4">
            <MicronutrientTable data={micros.data ?? []} />
          </TabsContent>

          <TabsContent value="goals" className="mt-4">
            <GoalProgressByDay data={comparison.data} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
