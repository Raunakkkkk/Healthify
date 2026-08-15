import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Sparkles, UtensilsCrossed } from "lucide-react";
import { MEAL_TYPE_LABELS } from "@healthify/shared";
import { formatTime } from "@/lib/utils";
import type { FoodEntryDto } from "@/types";

const PREVIEW_COUNT = 5;

/**
 * The most recent handful of today's entries.
 *
 * Rendered even when empty, unlike the previous version which hid the card
 * entirely — a new user then saw a dashboard with a gap where the answer to
 * "did that save?" should be, and no route to logging their first meal.
 */
export default function TodayEntries({
  entries,
  onLogFood,
}: {
  entries: FoodEntryDto[];
  onLogFood: () => void;
}) {
  const shown = entries.slice(0, PREVIEW_COUNT);
  const hidden = entries.length - shown.length;

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-3 space-y-0 pb-3">
        <h2 className="font-display text-base font-semibold">Today&rsquo;s entries</h2>
        {entries.length > 0 && (
          <Button variant="ghost" size="sm" asChild>
            <Link to="/meals">View all</Link>
          </Button>
        )}
      </CardHeader>

      <CardContent className="pt-0">
        {entries.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-8 text-center">
            <UtensilsCrossed className="mb-3 h-8 w-8 text-muted-foreground/50" aria-hidden />
            <p className="text-sm font-medium">Nothing logged yet today</p>
            <p className="mt-1 max-w-xs text-sm text-muted-foreground">
              Search a food, scan a nutrition label, or just tell the assistant what you ate.
            </p>
            <Button size="sm" className="mt-4" onClick={onLogFood}>
              Log your first meal
            </Button>
          </div>
        ) : (
          <>
            <ul className="space-y-2">
              {shown.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-center justify-between gap-3 rounded-lg border p-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-medium">{entry.foodName}</p>
                      {entry.source !== "MANUAL" && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-violet-500/10 px-1.5 py-0.5 text-[10px] font-medium text-violet-600 dark:bg-violet-500/20 dark:text-violet-400">
                          <Sparkles className="h-2.5 w-2.5" aria-hidden />
                          {entry.source === "AI_IMAGE" ? "Photo" : "Chat"}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {MEAL_TYPE_LABELS[entry.mealType]} &middot; {formatTime(entry.consumedAt)}
                    </p>
                  </div>
                  <span className="tabular shrink-0 text-sm font-semibold">
                    {Math.round(entry.calories)}
                    <span className="ml-1 text-xs font-normal text-muted-foreground">kcal</span>
                  </span>
                </li>
              ))}
            </ul>
            {hidden > 0 && (
              <p className="mt-3 text-center text-xs text-muted-foreground">
                {hidden} more {hidden === 1 ? "entry" : "entries"} today ·{" "}
                <Link to="/meals" className="font-medium text-primary hover:underline">
                  view all
                </Link>
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
