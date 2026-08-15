import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ChevronLeft,
  ChevronRight,
  CalendarIcon,
  Flame,
  Beef,
  Wheat,
  Droplets,
} from "lucide-react";
import { format } from "date-fns";
import { MEAL_TYPES, MEAL_TYPE_LABELS, type MealType } from "@healthify/shared";
import { useEntries } from "@/features/useEntries";
import { rangeLabel, shiftDate, useEntryFilters } from "@/features/useEntryFilters";
import { describeError } from "@/lib/errors";
import MealCard from "./MealCard";
import type { FoodEntryDto, RangeMode } from "@/types";

const RANGE_MODES: { value: RangeMode; label: string }[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "quarter", label: "Quarter" },
];

function StatTile({
  icon: Icon,
  label,
  value,
  unit,
}: {
  icon: typeof Flame;
  label: string;
  value: number;
  unit: string;
}) {
  return (
    <div className="rounded-lg border p-3">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon className="h-3.5 w-3.5" />
        {label}
      </div>
      <p className="mt-1 text-lg font-semibold tabular-nums">
        {Math.round(value)}
        <span className="ml-0.5 text-xs font-normal text-muted-foreground">{unit}</span>
      </p>
    </div>
  );
}

export default function MealTimeline() {
  const { filters, update } = useEntryFilters();

  // A month or quarter can hold more entries than one page, so the range view
  // asks for the maximum. Pagination proper lives on the list endpoint and is
  // exercised by the page controls below.
  const query = useEntries({
    from: `${filters.from}T00:00:00`,
    to: `${filters.to}T23:59:59.999`,
    mealType: filters.mealType,
    page: filters.page,
    pageSize: 100,
    sort: "consumedAt",
  });

  const entries: FoodEntryDto[] = query.data?.items ?? [];
  const today = format(new Date(), "yyyy-MM-dd");
  const canGoForward = shiftDate(filters.date, filters.mode, 1) <= today;

  const totals = entries.reduce(
    (acc, entry) => ({
      calories: acc.calories + entry.calories,
      proteinG: acc.proteinG + entry.proteinG,
      carbsG: acc.carbsG + entry.carbsG,
      fatG: acc.fatG + entry.fatG,
    }),
    { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  );

  const byMeal = (meal: MealType) => entries.filter((entry) => entry.mealType === meal);

  const entriesByDate = entries.reduce<Record<string, FoodEntryDto[]>>((acc, entry) => {
    const day = format(new Date(entry.consumedAt), "yyyy-MM-dd");
    (acc[day] ??= []).push(entry);
    return acc;
  }, {});

  const sortedDates = Object.keys(entriesByDate).sort((a, b) => b.localeCompare(a));

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="outline"
            className="h-9 w-9"
            aria-label="Previous period"
            onClick={() => update({ date: shiftDate(filters.date, filters.mode, -1) })}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>

          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className="h-9 min-w-52 gap-2">
                <CalendarIcon className="h-4 w-4" />
                {rangeLabel(filters.date, filters.mode)}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={new Date(`${filters.date}T12:00:00`)}
                onSelect={(date) => date && update({ date: format(date, "yyyy-MM-dd") })}
                disabled={(date) => date > new Date()}
              />
            </PopoverContent>
          </Popover>

          <Button
            size="icon"
            variant="outline"
            className="h-9 w-9"
            aria-label="Next period"
            disabled={!canGoForward}
            onClick={() => update({ date: shiftDate(filters.date, filters.mode, 1) })}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex gap-2">
          <Select
            value={filters.mealType ?? "ALL"}
            onValueChange={(value) =>
              update({ mealType: value === "ALL" ? undefined : (value as MealType) })
            }
          >
            <SelectTrigger className="h-9 w-36" aria-label="Filter by meal">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All meals</SelectItem>
              {MEAL_TYPES.map((meal) => (
                <SelectItem key={meal} value={meal}>
                  {MEAL_TYPE_LABELS[meal]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={filters.mode}
            onValueChange={(value) => update({ mode: value as RangeMode })}
          >
            <SelectTrigger className="h-9 w-28" aria-label="Range">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RANGE_MODES.map((mode) => (
                <SelectItem key={mode.value} value={mode.value}>
                  {mode.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {query.isPending ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((key) => (
            <Skeleton key={key} className="h-20" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatTile icon={Flame} label="Calories" value={totals.calories} unit="kcal" />
          <StatTile icon={Beef} label="Protein" value={totals.proteinG} unit="g" />
          <StatTile icon={Wheat} label="Carbs" value={totals.carbsG} unit="g" />
          <StatTile icon={Droplets} label="Fat" value={totals.fatG} unit="g" />
        </div>
      )}

      {query.isError ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-6 text-center">
          <p className="text-sm text-destructive">{describeError(query.error)}</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => void query.refetch()}>
            Try again
          </Button>
        </div>
      ) : query.isPending ? (
        <div className="space-y-3">
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="h-32" />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-lg border border-dashed p-10 text-center">
          <p className="text-sm font-medium">Nothing logged for this period</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Use “Log Food” above to add your first entry.
          </p>
        </div>
      ) : filters.mode === "day" ? (
        <div className="space-y-4">
          {MEAL_TYPES.map((meal) => (
            <MealCard key={meal} mealType={meal} entries={byMeal(meal)} />
          ))}
        </div>
      ) : (
        <div className="space-y-5">
          {sortedDates.map((date) => {
            const dayEntries = entriesByDate[date] ?? [];
            const dayCalories = dayEntries.reduce((sum, entry) => sum + entry.calories, 0);

            return (
              <div key={date}>
                <div className="mb-2 flex items-center justify-between">
                  <h4 className="text-sm font-semibold">
                    {date === today ? "Today" : format(new Date(`${date}T12:00:00`), "EEE d MMM")}
                  </h4>
                  <span className="text-xs font-medium text-muted-foreground">
                    {Math.round(dayCalories)} kcal &middot; {dayEntries.length}{" "}
                    {dayEntries.length === 1 ? "entry" : "entries"}
                  </span>
                </div>
                <div className="space-y-3">
                  {MEAL_TYPES.map((meal) => {
                    const mealEntries = dayEntries.filter((entry) => entry.mealType === meal);
                    if (mealEntries.length === 0) return null;
                    return <MealCard key={meal} mealType={meal} entries={mealEntries} />;
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
