import { useState } from "react";
import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Target } from "lucide-react";
import { format } from "date-fns";
import CalorieRing from "@/components/dashboard/CalorieRing";
import MacroRings from "@/components/dashboard/MacroRings";
import MealTypeSplit from "@/components/dashboard/MealTypeSplit";
import StatCards from "@/components/dashboard/StatCards";
import TodayEntries from "@/components/dashboard/TodayEntries";
import WeeklySparkline from "@/components/dashboard/WeeklySparkline";
import FoodEntryForm from "@/components/meals/FoodEntryForm";
import ErrorState from "@/components/common/ErrorState";
import { useAuthStore } from "@/store/authStore";
import { useCalorieTrend, useDailySummary } from "@/features/useReports";
import { isoDaysAgo, todayLocalIso } from "@/lib/reportDates";

const EMPTY_TOTALS = { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 };

function greetingFor(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export default function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const [showAddForm, setShowAddForm] = useState(false);

  // One request for the whole dashboard: totals, the active goal, progress and
  // today's meals all arrive together, so the first paint needs a single round
  // trip and the numbers cannot disagree with each other.
  const summary = useDailySummary();
  const trend = useCalorieTrend(isoDaysAgo(6), todayLocalIso());

  const firstName = user?.name.split(" ")[0] ?? "";

  if (summary.isError) {
    return <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />;
  }

  const data = summary.data;
  const goal = data?.goal ?? null;
  const consumed = data?.consumed ?? EMPTY_TOTALS;
  const meals = data?.mealsToday ?? [];

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight lg:text-3xl">
            {greetingFor(new Date().getHours())}
            {firstName === "" ? "" : `, ${firstName}`}
          </h1>
          <p className="text-sm text-muted-foreground lg:text-base">
            {format(new Date(), "EEEE, d MMMM")}
          </p>
        </div>
        <Button onClick={() => setShowAddForm(true)} className="gap-2 sm:h-10 sm:px-4">
          <Plus className="h-4 w-4" aria-hidden />
          Log food
        </Button>
      </div>

      {/*
        Rendered from a successful response where `hasGoal` is false — not from
        a failed request. A new user gets a next step, not an error.
      */}
      {!summary.isPending && data?.hasGoal === false && <GoalPrompt />}

      <StatCards summary={data} />

      <div className="grid gap-4 sm:gap-5 lg:grid-cols-3">
        <Tile title="Today's calories">
          {summary.isPending ? (
            <div className="flex justify-center">
              <Skeleton className="h-40 w-40 rounded-full" />
            </div>
          ) : (
            <div className="flex justify-center">
              <CalorieRing consumed={consumed.calories} target={goal?.dailyCalories ?? 0} />
            </div>
          )}
        </Tile>

        <Tile title="Macros" description="Against today's targets">
          {summary.isPending ? (
            <Skeleton className="h-32 w-full" />
          ) : (
            <div className="flex justify-center py-2">
              <MacroRings
                protein={consumed.proteinG}
                carbs={consumed.carbsG}
                fats={consumed.fatG}
                proteinTarget={goal?.proteinG ?? 0}
                carbsTarget={goal?.carbsG ?? 0}
                fatTarget={goal?.fatG ?? 0}
              />
            </div>
          )}
        </Tile>

        <Tile title="Last 7 days">
          {trend.isPending ? (
            <Skeleton className="h-44 w-full" />
          ) : trend.isError ? (
            <ErrorState error={trend.error} onRetry={() => void trend.refetch()} compact />
          ) : (
            <WeeklySparkline data={trend.data ?? []} calorieTarget={goal?.dailyCalories} />
          )}
        </Tile>
      </div>

      <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
        <Tile title="Where today's calories came from">
          {summary.isPending ? (
            <Skeleton className="h-36 w-full" />
          ) : (
            <MealTypeSplit
              byMealType={data?.byMealType ?? ({} as never)}
              total={consumed.calories}
            />
          )}
        </Tile>

        {summary.isPending ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <TodayEntries entries={meals} onLogFood={() => setShowAddForm(true)} />
        )}
      </div>

      {showAddForm && <FoodEntryForm open={showAddForm} onClose={() => setShowAddForm(false)} />}
    </div>
  );
}

function Tile({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <h2 className="font-display text-sm font-semibold text-muted-foreground">{title}</h2>
        {description !== undefined && (
          <p className="text-xs text-muted-foreground/80">{description}</p>
        )}
      </CardHeader>
      <CardContent className="pt-0">{children}</CardContent>
    </Card>
  );
}

function GoalPrompt() {
  return (
    <Card className="border-primary/30 bg-gradient-to-r from-primary/10 via-primary/5 to-background">
      <CardContent className="flex flex-col items-start gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Target className="h-5 w-5" aria-hidden />
          </div>
          <div>
            <p className="font-semibold">Set your daily targets</p>
            <p className="text-sm text-muted-foreground">
              Add calorie and macro goals to start measuring progress against something.
            </p>
          </div>
        </div>
        <Button asChild className="w-full shrink-0 gap-2 sm:w-auto">
          <Link to="/goals">
            <Target className="h-4 w-4" aria-hidden /> Set goals
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
