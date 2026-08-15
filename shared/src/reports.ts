import { z } from "zod";
import { isoDateSchema } from "./entries.js";
import type { MicronutrientKey } from "./micronutrients.js";
import type { MealType } from "./nutrition.js";
import type { FoodEntryDto } from "./entries.js";
import type { GoalDto } from "./goals.js";

/**
 * Reports bucket entries into calendar days, and a calendar day only exists
 * relative to a timezone. `tz` is therefore part of the contract rather than an
 * assumption: the client sends the browser's resolved zone, and the server
 * groups with `AT TIME ZONE` so a meal logged at 23:30 stays on its own day.
 *
 * When omitted, the server falls back to APP_TIMEZONE. It never falls back to
 * UTC — that is precisely the bug this design exists to prevent.
 */
export const timeZoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, "Must be a valid IANA timezone, for example Asia/Kolkata");

export const dateRangeQuerySchema = z
  .object({
    from: isoDateSchema,
    to: isoDateSchema,
    tz: timeZoneSchema.optional(),
  })
  .refine((value) => value.from <= value.to, {
    message: "`from` must be on or before `to`",
    path: ["from"],
  });

export type DateRangeQuery = z.output<typeof dateRangeQuerySchema>;

export const summaryQuerySchema = z.object({
  date: isoDateSchema.optional(),
  tz: timeZoneSchema.optional(),
});
export type SummaryQuery = z.output<typeof summaryQuerySchema>;

export const macroGroupBySchema = z.enum(["day", "total"]);

export const macroQuerySchema = z
  .object({
    from: isoDateSchema,
    to: isoDateSchema,
    tz: timeZoneSchema.optional(),
    groupBy: macroGroupBySchema.default("day"),
  })
  .refine((value) => value.from <= value.to, {
    message: "`from` must be on or before `to`",
    path: ["from"],
  });

export type MacroQuery = z.output<typeof macroQuerySchema>;

// --- response shapes ----------------------------------------------------------

export interface MacroTotals {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

/** One calendar day. Days with no entries are present with zeros, not absent. */
export interface DailyTotals extends MacroTotals {
  date: string;
  entryCount: number;
}

export interface CalorieTrendPoint extends DailyTotals {
  /** The target in force on this specific day, or null if no goal covered it. */
  calorieTarget: number | null;
}

export interface MicronutrientTotal {
  key: MicronutrientKey;
  label: string;
  unit: string;
  total: number;
  /** Divided by the number of days in the requested range, not a fixed week. */
  dailyAverage: number;
}

export interface GoalComparisonRow {
  date: string;
  actual: MacroTotals;
  target: MacroTotals | null;
}

export interface GoalComparison {
  daily: GoalComparisonRow[];
  averages: MacroTotals;
  targets: MacroTotals | null;
  /** Fraction of target achieved, or null where no target applied. */
  progress: {
    calories: number | null;
    proteinG: number | null;
    carbsG: number | null;
    fatG: number | null;
  };
}

/** The dashboard, in one request. */
export interface DailySummary {
  date: string;
  timeZone: string;
  goal: GoalDto | null;
  hasGoal: boolean;
  consumed: MacroTotals;
  remainingCalories: number | null;
  progress: {
    calories: number | null;
    proteinG: number | null;
    carbsG: number | null;
    fatG: number | null;
  };
  mealsToday: FoodEntryDto[];
  byMealType: Record<MealType, MacroTotals>;
}
