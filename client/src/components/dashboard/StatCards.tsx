import { Link } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Flame, Sparkles, Target, TrendingUp, type LucideIcon } from "lucide-react";
import type { DailySummary } from "@/types";

interface Stat {
  key: string;
  icon: LucideIcon;
  value: string;
  label: string;
  /** Present when the tile navigates somewhere. */
  to?: string;
  hint?: string;
}

/**
 * The four headline figures.
 *
 * The navigable tiles are anchors, not `<Card onClick>`. A div with a click
 * handler is invisible to the keyboard, absent from the tab order, announced as
 * nothing in particular by a screen reader, and cannot be opened in a new tab —
 * four separate failures that a real link fixes at once, with no loss of styling.
 */
function toStats(summary: DailySummary): Stat[] {
  const progress = summary.progress.calories;

  return [
    {
      key: "entries",
      icon: TrendingUp,
      value: String(summary.mealsToday.length),
      label: "Entries today",
      to: "/meals",
      hint: "View all meals",
    },
    {
      key: "target",
      icon: Target,
      // An em dash, not a zero: no goal is set, and "0 kcal" is a target
      // somebody chose.
      value: summary.goal === null ? "—" : summary.goal.dailyCalories.toLocaleString(),
      label: "Calorie target",
      to: "/goals",
      hint: summary.goal === null ? "Set a target" : "Edit your targets",
    },
    {
      key: "ai",
      icon: Sparkles,
      value: String(summary.mealsToday.filter((entry) => entry.source !== "MANUAL").length),
      label: "AI-logged entries",
    },
    {
      key: "progress",
      icon: Flame,
      // null, not 0, when there is no target — "0% of nothing" is meaningless.
      value: progress === null ? "—" : `${Math.round(progress * 100)}%`,
      label: "Goal progress",
    },
  ];
}

export default function StatCards({ summary }: { summary: DailySummary | undefined }) {
  if (summary === undefined) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((key) => (
          <Skeleton key={key} className="h-[4.75rem]" />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {toStats(summary).map((stat) => {
        const body = (
          <CardContent className="flex items-center gap-3 p-3.5 sm:gap-4 sm:p-4">
            <div className="shrink-0 rounded-lg bg-primary/10 p-2 sm:p-2.5">
              <stat.icon className="h-4 w-4 text-primary sm:h-5 sm:w-5" aria-hidden />
            </div>
            <div className="min-w-0">
              <p className="tabular text-xl font-bold leading-tight sm:text-2xl">{stat.value}</p>
              <p className="truncate text-xs text-muted-foreground">{stat.label}</p>
            </div>
          </CardContent>
        );

        if (stat.to === undefined) {
          return <Card key={stat.key}>{body}</Card>;
        }

        return (
          <Card
            key={stat.key}
            className="transition-colors focus-within:border-primary/50 hover:bg-muted/50"
          >
            <Link
              to={stat.to}
              className="block rounded-lg"
              aria-label={`${stat.label}. ${stat.hint ?? ""}`}
            >
              {body}
            </Link>
          </Card>
        );
      })}
    </div>
  );
}
