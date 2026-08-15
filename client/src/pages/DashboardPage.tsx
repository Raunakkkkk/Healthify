import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Sparkles, Target, TrendingUp } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { MEAL_TYPE_LABELS } from "@healthify/shared";
import CalorieRing from "@/components/dashboard/CalorieRing";
import MacroRings from "@/components/dashboard/MacroRings";
import WeeklySparkline from "@/components/dashboard/WeeklySparkline";
import FoodEntryForm from "@/components/meals/FoodEntryForm";
import { useAuthStore } from "@/store/authStore";
import { useCalorieTrend, useDailySummary } from "@/features/useReports";
import { describeError } from "@/lib/errors";
import { isoDaysAgo, todayLocalIso } from "@/lib/reportDates";

export default function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  const [showAddForm, setShowAddForm] = useState(false);

  // One request for the whole dashboard: totals, the active goal, progress and
  // today's meals all arrive together, so the first paint needs a single round
  // trip and the numbers cannot disagree with each other.
  const summary = useDailySummary();

  const to = todayLocalIso();
  const from = isoDaysAgo(6);
  const trend = useCalorieTrend(from, to);

  const firstName = user?.name.split(" ")[0] ?? "";
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  if (summary.isError) {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-6 text-center">
        <p className="text-sm text-destructive">{describeError(summary.error)}</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={() => void summary.refetch()}>
          Try again
        </Button>
      </div>
    );
  }

  const data = summary.data;
  const goal = data?.goal ?? null;
  const consumed = data?.consumed ?? { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 };
  const meals = data?.mealsToday ?? [];
  const aiLogged = meals.filter((entry) => entry.source !== "MANUAL").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between lg:gap-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight lg:text-3xl">
            {greeting}
            {firstName === "" ? "" : `, ${firstName}`}
          </h1>
          <p className="text-sm text-muted-foreground lg:text-base">
            {format(new Date(), "EEEE, d MMMM")}
          </p>
        </div>
        <Button onClick={() => setShowAddForm(true)} size="sm" className="gap-2 sm:h-10 sm:px-4">
          <Plus className="h-4 w-4" />
          <span>Log food</span>
        </Button>
      </div>

      {/*
        Rendered from a successful response where `hasGoal` is false — not from a
        failed request. A new user gets a next step, not an error.
      */}
      {!summary.isPending && !data?.hasGoal && (
        <Card className="border-primary/30 bg-gradient-to-r from-primary/10 via-primary/5 to-background">
          <CardContent className="flex flex-col items-center gap-4 p-6 sm:flex-row sm:justify-between">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                <Target className="h-6 w-6" />
              </div>
              <div>
                <p className="text-lg font-semibold">Set your daily targets</p>
                <p className="text-sm text-muted-foreground">
                  Add calorie and macro goals to start measuring progress against something.
                </p>
              </div>
            </div>
            <Button size="lg" onClick={() => navigate("/goals")} className="shrink-0 gap-2">
              <Target className="h-4 w-4" /> Set goals
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Today&rsquo;s calories
            </CardTitle>
          </CardHeader>
          <CardContent className="flex justify-center pt-2">
            {summary.isPending ? (
              <Skeleton className="h-40 w-40 rounded-full" />
            ) : (
              <CalorieRing consumed={consumed.calories} target={goal?.dailyCalories ?? 0} />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Macros</CardTitle>
          </CardHeader>
          <CardContent className="flex justify-center pt-4">
            {summary.isPending ? (
              <Skeleton className="h-32 w-full" />
            ) : (
              <MacroRings
                protein={consumed.proteinG}
                carbs={consumed.carbsG}
                fats={consumed.fatG}
                proteinTarget={goal?.proteinG ?? 0}
                carbsTarget={goal?.carbsG ?? 0}
                fatTarget={goal?.fatG ?? 0}
              />
            )}
          </CardContent>
        </Card>

        <Card className="md:col-span-2 lg:col-span-1">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">7-day trend</CardTitle>
          </CardHeader>
          <CardContent>
            {trend.isPending ? (
              <Skeleton className="h-48 w-full" />
            ) : (
              <WeeklySparkline data={trend.data ?? []} calorieTarget={goal?.dailyCalories} />
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card
          className="cursor-pointer transition-colors hover:bg-muted/50"
          onClick={() => navigate("/meals")}
        >
          <CardContent className="flex items-center gap-4 p-4">
            <div className="rounded-lg bg-primary/10 p-2.5">
              <TrendingUp className="h-5 w-5 text-primary" />
            </div>
            <div>
              <p className="text-2xl font-bold tabular-nums">{meals.length}</p>
              <p className="text-xs text-muted-foreground">Entries today</p>
            </div>
          </CardContent>
        </Card>

        <Card
          className="cursor-pointer transition-colors hover:bg-muted/50"
          onClick={() => navigate("/goals")}
        >
          <CardContent className="flex items-center gap-4 p-4">
            <div className="rounded-lg bg-primary/10 p-2.5">
              <Target className="h-5 w-5 text-primary" />
            </div>
            <div>
              <p className="text-2xl font-bold tabular-nums">{goal?.dailyCalories ?? "—"}</p>
              <p className="text-xs text-muted-foreground">Calorie target</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center gap-4 p-4">
            <div className="rounded-lg bg-primary/10 p-2.5">
              <Sparkles className="h-5 w-5 text-primary" />
            </div>
            <div>
              <p className="text-2xl font-bold tabular-nums">{aiLogged}</p>
              <p className="text-xs text-muted-foreground">AI-logged entries</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center gap-4 p-4">
            <div className="rounded-lg bg-primary/10 p-2.5">
              <TrendingUp className="h-5 w-5 text-primary" />
            </div>
            <div>
              <p className="text-2xl font-bold tabular-nums">
                {/* null, not 0, when there is no target — "0% of nothing" is meaningless. */}
                {data?.progress.calories === null || data?.progress.calories === undefined
                  ? "—"
                  : `${Math.round(data.progress.calories * 100)}%`}
              </p>
              <p className="text-xs text-muted-foreground">Goal progress</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {meals.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Today&rsquo;s entries</CardTitle>
              <Button variant="ghost" size="sm" onClick={() => navigate("/meals")}>
                View all
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {meals.slice(0, 5).map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between rounded-lg border p-3"
                >
                  <div>
                    <p className="text-sm font-medium">{entry.foodName}</p>
                    <p className="text-xs text-muted-foreground">
                      {MEAL_TYPE_LABELS[entry.mealType]}
                    </p>
                  </div>
                  <span className="text-sm font-semibold tabular-nums">
                    {Math.round(entry.calories)} kcal
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {showAddForm && <FoodEntryForm open={showAddForm} onClose={() => setShowAddForm(false)} />}
    </div>
  );
}
