import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import {
  addDays,
  addMonths,
  addQuarters,
  addWeeks,
  endOfMonth,
  endOfQuarter,
  endOfWeek,
  format,
  startOfMonth,
  startOfQuarter,
  startOfWeek,
  subDays,
  subMonths,
  subQuarters,
  subWeeks,
} from "date-fns";
import type { MealType } from "@healthify/shared";
import type { RangeMode } from "@/types";

/**
 * Meal-list filters, held in the URL rather than in component state.
 *
 * That makes the current view shareable and survivable across a refresh, and it
 * means the browser's back button steps through filter changes the way a user
 * expects. It also keeps the filters out of React state entirely, so there is
 * one source of truth.
 */

const RANGE_MODES: RangeMode[] = ["day", "week", "month", "quarter"];

function isRangeMode(value: string | null): value is RangeMode {
  return value !== null && RANGE_MODES.includes(value as RangeMode);
}

function localDateString(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

/** Inclusive local-day bounds for the mode, as `YYYY-MM-DD`. */
export function rangeBounds(date: string, mode: RangeMode): { from: string; to: string } {
  // Midday avoids the date shifting when parsed near a DST boundary.
  const anchor = new Date(`${date}T12:00:00`);

  switch (mode) {
    case "week":
      return {
        from: localDateString(startOfWeek(anchor, { weekStartsOn: 1 })),
        to: localDateString(endOfWeek(anchor, { weekStartsOn: 1 })),
      };
    case "month":
      return {
        from: localDateString(startOfMonth(anchor)),
        to: localDateString(endOfMonth(anchor)),
      };
    case "quarter":
      return {
        from: localDateString(startOfQuarter(anchor)),
        to: localDateString(endOfQuarter(anchor)),
      };
    case "day":
    default:
      return { from: date, to: date };
  }
}

export function shiftDate(date: string, mode: RangeMode, direction: 1 | -1): string {
  const anchor = new Date(`${date}T12:00:00`);
  const forward = { day: addDays, week: addWeeks, month: addMonths, quarter: addQuarters };
  const backward = { day: subDays, week: subWeeks, month: subMonths, quarter: subQuarters };

  return localDateString((direction === 1 ? forward : backward)[mode](anchor, 1));
}

export function rangeLabel(date: string, mode: RangeMode): string {
  const anchor = new Date(`${date}T12:00:00`);
  const today = localDateString(new Date());

  switch (mode) {
    case "week": {
      const { from, to } = rangeBounds(date, mode);
      return `${format(new Date(`${from}T12:00:00`), "d MMM")} – ${format(new Date(`${to}T12:00:00`), "d MMM yyyy")}`;
    }
    case "month":
      return format(anchor, "MMMM yyyy");
    case "quarter":
      return `Q${Math.ceil((anchor.getMonth() + 1) / 3)} ${anchor.getFullYear()}`;
    case "day":
    default:
      return date === today ? "Today" : format(anchor, "EEEE d MMMM yyyy");
  }
}

export interface EntryFilters {
  date: string;
  mode: RangeMode;
  mealType: MealType | undefined;
  page: number;
  from: string;
  to: string;
}

export function useEntryFilters() {
  const [searchParams, setSearchParams] = useSearchParams();

  const filters = useMemo<EntryFilters>(() => {
    const date = searchParams.get("date") ?? localDateString(new Date());
    const modeParam = searchParams.get("mode");
    const mode: RangeMode = isRangeMode(modeParam) ? modeParam : "day";
    const mealParam = searchParams.get("mealType");
    const pageParam = Number(searchParams.get("page"));

    return {
      date,
      mode,
      mealType: (mealParam ?? undefined) as MealType | undefined,
      page: Number.isInteger(pageParam) && pageParam > 0 ? pageParam : 1,
      ...rangeBounds(date, mode),
    };
  }, [searchParams]);

  const update = useCallback(
    (changes: Partial<Pick<EntryFilters, "date" | "mode" | "mealType" | "page">>) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);

          for (const [key, value] of Object.entries(changes)) {
            if (value === undefined || value === "") next.delete(key);
            else next.set(key, String(value));
          }

          // Any filter change invalidates the current page number — staying on
          // page 4 of a narrower result set shows an empty table.
          if (!("page" in changes)) next.delete("page");

          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  return { filters, update };
}
