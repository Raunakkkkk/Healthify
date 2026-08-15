import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";
import { format } from "date-fns";
import { MEAL_TYPES, MEAL_TYPE_LABELS, type MealType } from "@healthify/shared";
import { rangeLabel, shiftDate, type EntryFilters } from "@/features/useEntryFilters";
import type { RangeMode } from "@/types";

const RANGE_MODES: Array<{ value: RangeMode; label: string }> = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "quarter", label: "Quarter" },
];

interface Props {
  filters: EntryFilters;
  update: (patch: Partial<Pick<EntryFilters, "date" | "mode" | "mealType" | "page">>) => void;
  today: string;
}

/**
 * Period stepper, date picker, meal filter and range selector.
 *
 * Stacks on a phone rather than scrolling sideways: four controls at 36px do
 * not fit across 375px, and a horizontally scrolling toolbar hides the range
 * selector off the right edge where nobody looks for it.
 */
export default function EntryFilterBar({ filters, update, today }: Props) {
  const canGoForward = shiftDate(filters.date, filters.mode, 1) <= today;

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
      <div className="flex items-center gap-1">
        <Button
          size="icon"
          variant="outline"
          className="h-9 w-9 shrink-0"
          aria-label={`Previous ${filters.mode}`}
          onClick={() => update({ date: shiftDate(filters.date, filters.mode, -1) })}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </Button>

        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" className="h-9 min-w-0 flex-1 gap-2 sm:min-w-52 sm:flex-none">
              <CalendarIcon className="h-4 w-4 shrink-0" aria-hidden />
              <span className="truncate">{rangeLabel(filters.date, filters.mode)}</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="single"
              // Midday, not midnight: parsing `${date}T00:00:00` in a zone
              // behind UTC lands on the previous day.
              selected={new Date(`${filters.date}T12:00:00`)}
              onSelect={(date) => date && update({ date: format(date, "yyyy-MM-dd") })}
              disabled={(date) => date > new Date()}
            />
          </PopoverContent>
        </Popover>

        <Button
          size="icon"
          variant="outline"
          className="h-9 w-9 shrink-0"
          aria-label={`Next ${filters.mode}`}
          disabled={!canGoForward}
          onClick={() => update({ date: shiftDate(filters.date, filters.mode, 1) })}
        >
          <ChevronRight className="h-4 w-4" aria-hidden />
        </Button>
      </div>

      <div className="flex gap-2">
        <Select
          value={filters.mealType ?? "ALL"}
          onValueChange={(value) =>
            update({ mealType: value === "ALL" ? undefined : (value as MealType) })
          }
        >
          <SelectTrigger className="h-9 flex-1 sm:w-36 sm:flex-none" aria-label="Filter by meal">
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
          <SelectTrigger className="h-9 flex-1 sm:w-28 sm:flex-none" aria-label="Range length">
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
  );
}
