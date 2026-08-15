import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Beef, Droplets, Flame, UtensilsCrossed, Wheat, type LucideIcon } from "lucide-react";
import { format } from "date-fns";
import { MEAL_TYPES, type MealType } from "@healthify/shared";
import { useEntries } from "@/features/useEntries";
import { useEntryFilters } from "@/features/useEntryFilters";
import ErrorState from "@/components/common/ErrorState";
import EntryFilterBar from "./EntryFilterBar";
import MealCard from "./MealCard";
import type { FoodEntryDto, MacroTotals } from "@/types";

const EMPTY_TOTALS: MacroTotals = { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 };

function StatTile({
  icon: Icon,
  label,
  value,
  unit,
}: {
  icon: LucideIcon;
  label: string;
  value: number;
  unit: string;
}) {
  return (
    <div className="rounded-lg border p-3">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span className="truncate">{label}</span>
      </div>
      <p className="tabular mt-1 text-lg font-semibold">
        {Math.round(value)}
        <span className="ml-0.5 text-xs font-normal text-muted-foreground">{unit}</span>
      </p>
    </div>
  );
}

function sumMacros(entries: FoodEntryDto[]): MacroTotals {
  return entries.reduce<MacroTotals>(
    (accumulator, entry) => ({
      calories: accumulator.calories + entry.calories,
      proteinG: accumulator.proteinG + entry.proteinG,
      carbsG: accumulator.carbsG + entry.carbsG,
      fatG: accumulator.fatG + entry.fatG,
    }),
    EMPTY_TOTALS,
  );
}

export default function MealTimeline() {
  const { filters, update } = useEntryFilters();

  // A month or quarter can hold more entries than one page, so the range view
  // asks for the maximum.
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
  const totals = sumMacros(entries);

  return (
    <div className="space-y-5">
      <EntryFilterBar filters={filters} update={update} today={today} />

      {query.isPending ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((key) => (
            <Skeleton key={key} className="h-[4.5rem]" />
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
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.isPending ? (
        <div className="space-y-3">
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="h-32" />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <EmptyRange
          hasFilter={filters.mealType !== undefined}
          onClearFilter={() => update({ mealType: undefined })}
        />
      ) : filters.mode === "day" ? (
        <div className="space-y-4">
          {MEAL_TYPES.map((meal) => (
            <MealCard
              key={meal}
              mealType={meal}
              entries={entries.filter((entry) => entry.mealType === meal)}
            />
          ))}
        </div>
      ) : (
        <GroupedByDay entries={entries} today={today} />
      )}
    </div>
  );
}

/**
 * Distinguishes "you logged nothing" from "your filter excluded everything".
 *
 * The previous version showed one message for both, which is how a user ends up
 * convinced their lunch entry vanished when they had simply left the meal
 * filter on Breakfast.
 */
function EmptyRange({
  hasFilter,
  onClearFilter,
}: {
  hasFilter: boolean;
  onClearFilter: () => void;
}) {
  return (
    <div className="flex flex-col items-center rounded-lg border border-dashed px-6 py-12 text-center">
      <UtensilsCrossed className="mb-3 h-8 w-8 text-muted-foreground/50" aria-hidden />
      <p className="text-sm font-medium">
        {hasFilter ? "No entries match this filter" : "Nothing logged for this period"}
      </p>
      <p className="mt-1 max-w-xs text-sm text-muted-foreground">
        {hasFilter
          ? "There may be entries in other meals for this period."
          : "Use “Log food” above to add your first entry."}
      </p>
      {hasFilter && (
        <Button variant="outline" size="sm" className="mt-4" onClick={onClearFilter}>
          Show all meals
        </Button>
      )}
    </div>
  );
}

/** Week, month and quarter views: entries grouped by local day, newest first. */
function GroupedByDay({ entries, today }: { entries: FoodEntryDto[]; today: string }) {
  const byDate = entries.reduce<Record<string, FoodEntryDto[]>>((accumulator, entry) => {
    const day = format(new Date(entry.consumedAt), "yyyy-MM-dd");
    (accumulator[day] ??= []).push(entry);
    return accumulator;
  }, {});

  const dates = Object.keys(byDate).sort((a, b) => b.localeCompare(a));

  return (
    <div className="space-y-5">
      {dates.map((date) => {
        const dayEntries = byDate[date] ?? [];
        const dayCalories = sumMacros(dayEntries).calories;

        return (
          <section key={date}>
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <h3 className="text-sm font-semibold">
                {date === today ? "Today" : format(new Date(`${date}T12:00:00`), "EEE d MMM")}
              </h3>
              <span className="tabular shrink-0 text-xs font-medium text-muted-foreground">
                {Math.round(dayCalories)} kcal &middot; {dayEntries.length}{" "}
                {dayEntries.length === 1 ? "entry" : "entries"}
              </span>
            </div>
            <div className="space-y-3">
              {MEAL_TYPES.map((meal: MealType) => {
                const mealEntries = dayEntries.filter((entry) => entry.mealType === meal);
                if (mealEntries.length === 0) return null;
                return <MealCard key={meal} mealType={meal} entries={mealEntries} />;
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
