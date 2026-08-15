import { sql } from "drizzle-orm";
import {
  MEAL_TYPES,
  MICRONUTRIENTS,
  MICRONUTRIENT_KEYS,
  isMicronutrientKey,
  type CalorieTrendPoint,
  type DailySummary,
  type DailyTotals,
  type GoalComparison,
  type MacroTotals,
  type MealType,
  type MicronutrientTotal,
} from "@healthify/shared";
import { getDb } from "../db/client.js";
import { logger } from "../config/logger.js";
import * as entryRepo from "../repositories/foodEntryRepository.js";
import type { UserId } from "../repositories/types.js";
import { toFoodEntryDto } from "./mappers.js";
import { findActiveGoal } from "./goalService.js";

/**
 * Report aggregation, entirely in SQL.
 *
 * Two properties this file exists to guarantee:
 *
 * 1. **Days are bucketed in the requested timezone**, via
 *    `(consumed_at AT TIME ZONE $tz)::date`. The previous implementation grouped
 *    in UTC while generating its day labels from local midnight, so the two key
 *    spaces never met and every day rendered as zero outside UTC.
 *
 * 2. **Gaps are filled by the database**, via `generate_series` left-joined to
 *    the totals. A day with no entries comes back as a real zero, so a line
 *    chart cannot silently connect across a missing day and imply data that was
 *    never there.
 *
 * The range predicate compares `consumed_at` against pre-computed timestamptz
 * bounds rather than wrapping the column in a function, so the
 * `(user_id, consumed_at)` index is still used.
 */

/** Local midnight of `date` in `tz`, as an instant. */
function dayStart(date: string, tz: string) {
  return sql`(${date}::date)::timestamp AT TIME ZONE ${tz}`;
}

/** Local midnight of the day *after* `date`, so the bound is half-open. */
function dayAfter(date: string, tz: string) {
  return sql`((${date}::date + 1))::timestamp AT TIME ZONE ${tz}`;
}

/** `(consumed_at AT TIME ZONE $tz)::date` — the calendar day an entry falls on. */
function localDay(tz: string) {
  return sql`(food_entries.consumed_at AT TIME ZONE ${tz})::date`;
}

/** Index signature required by drizzle's `execute<T>` row constraint. */
interface DailyRow extends Record<string, unknown> {
  date: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  entry_count: number;
  calorie_target: number | null;
  protein_target: number | null;
  carbs_target: number | null;
  fat_target: number | null;
}

/**
 * Per-day totals with the goal that applied on each day, gap-filled.
 *
 * The goal join is a plain LEFT JOIN because the `health_goals_no_overlap`
 * exclusion constraint guarantees at most one goal covers any day — without it
 * this would fan out and double-count every entry.
 */
async function dailyRows(
  userId: UserId,
  from: string,
  to: string,
  tz: string,
): Promise<DailyRow[]> {
  const rows = await getDb().execute<DailyRow>(sql`
    WITH days AS (
      SELECT generate_series(${from}::date, ${to}::date, interval '1 day')::date AS day
    ),
    totals AS (
      SELECT ${localDay(tz)} AS day,
             sum(food_entries.calories)  AS calories,
             sum(food_entries.protein_g) AS protein_g,
             sum(food_entries.carbs_g)   AS carbs_g,
             sum(food_entries.fat_g)     AS fat_g,
             count(*)                    AS entry_count
      FROM food_entries
      WHERE food_entries.user_id = ${userId}
        AND food_entries.consumed_at >= ${dayStart(from, tz)}
        AND food_entries.consumed_at <  ${dayAfter(to, tz)}
      GROUP BY 1
    )
    SELECT
      d.day::text                          AS date,
      coalesce(t.calories, 0)::float       AS calories,
      coalesce(t.protein_g, 0)::float      AS protein_g,
      coalesce(t.carbs_g, 0)::float        AS carbs_g,
      coalesce(t.fat_g, 0)::float          AS fat_g,
      coalesce(t.entry_count, 0)::int      AS entry_count,
      g.daily_calories::float              AS calorie_target,
      g.protein_g::float                   AS protein_target,
      g.carbs_g::float                     AS carbs_target,
      g.fat_g::float                       AS fat_target
    FROM days d
    LEFT JOIN totals t ON t.day = d.day
    LEFT JOIN health_goals g
      ON g.user_id = ${userId}
     AND d.day >= g.start_date
     AND (g.end_date IS NULL OR d.day <= g.end_date)
    ORDER BY d.day
  `);

  return [...rows];
}

function toTotals(row: DailyRow): MacroTotals {
  return {
    calories: row.calories,
    proteinG: row.protein_g,
    carbsG: row.carbs_g,
    fatG: row.fat_g,
  };
}

export async function getCalorieTrend(
  userId: UserId,
  from: string,
  to: string,
  tz: string,
): Promise<CalorieTrendPoint[]> {
  const rows = await dailyRows(userId, from, to, tz);

  return rows.map((row) => ({
    date: row.date,
    calories: row.calories,
    proteinG: row.protein_g,
    carbsG: row.carbs_g,
    fatG: row.fat_g,
    entryCount: row.entry_count,
    calorieTarget: row.calorie_target,
  }));
}

export async function getMacroBreakdown(
  userId: UserId,
  from: string,
  to: string,
  tz: string,
  groupBy: "day" | "total",
): Promise<DailyTotals[] | MacroTotals> {
  const rows = await dailyRows(userId, from, to, tz);

  if (groupBy === "total") {
    return rows.reduce<MacroTotals>(
      (acc, row) => ({
        calories: acc.calories + row.calories,
        proteinG: acc.proteinG + row.protein_g,
        carbsG: acc.carbsG + row.carbs_g,
        fatG: acc.fatG + row.fat_g,
      }),
      { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 },
    );
  }

  return rows.map((row) => ({ date: row.date, entryCount: row.entry_count, ...toTotals(row) }));
}

/**
 * Micronutrient totals across the range.
 *
 * `dailyAverage` divides by the actual number of days requested. The previous
 * implementation divided by a hard-coded 7, so a 30-day range reported an
 * average roughly four times too low.
 */
export async function getMicronutrientSummary(
  userId: UserId,
  from: string,
  to: string,
  tz: string,
): Promise<MicronutrientTotal[]> {
  const rows = await getDb().execute<{ key: string; total: number }>(sql`
    SELECT micro.key AS key, sum(micro.value::numeric)::float AS total
    FROM food_entries, jsonb_each_text(food_entries.micronutrients) AS micro(key, value)
    WHERE food_entries.user_id = ${userId}
      AND food_entries.consumed_at >= ${dayStart(from, tz)}
      AND food_entries.consumed_at <  ${dayAfter(to, tz)}
      AND micro.value ~ '^-?[0-9]+(\\.[0-9]+)?$'
    GROUP BY micro.key
  `);

  const dayCount = countDaysInclusive(from, to);
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.key, row.total);

  // Driven by the catalog, not by what happens to be stored, so the report has
  // a stable set of rows and a nutrient nobody logged shows as zero rather than
  // vanishing from the table.
  return MICRONUTRIENT_KEYS.filter(isMicronutrientKey).map((key) => {
    const total = totals.get(key) ?? 0;
    return {
      key,
      label: MICRONUTRIENTS[key].label,
      unit: MICRONUTRIENTS[key].unit,
      total: round(total),
      dailyAverage: round(total / dayCount),
    };
  });
}

export async function getGoalComparison(
  userId: UserId,
  from: string,
  to: string,
  tz: string,
): Promise<GoalComparison> {
  const rows = await dailyRows(userId, from, to, tz);
  const dayCount = rows.length || 1;

  const summed = rows.reduce(
    (acc, row) => ({
      calories: acc.calories + row.calories,
      proteinG: acc.proteinG + row.protein_g,
      carbsG: acc.carbsG + row.carbs_g,
      fatG: acc.fatG + row.fat_g,
      targetCalories: acc.targetCalories + (row.calorie_target ?? 0),
      targetProtein: acc.targetProtein + (row.protein_target ?? 0),
      targetCarbs: acc.targetCarbs + (row.carbs_target ?? 0),
      targetFat: acc.targetFat + (row.fat_target ?? 0),
      daysWithGoal: acc.daysWithGoal + (row.calorie_target === null ? 0 : 1),
    }),
    {
      calories: 0,
      proteinG: 0,
      carbsG: 0,
      fatG: 0,
      targetCalories: 0,
      targetProtein: 0,
      targetCarbs: 0,
      targetFat: 0,
      daysWithGoal: 0,
    },
  );

  const averages: MacroTotals = {
    calories: round(summed.calories / dayCount),
    proteinG: round(summed.proteinG / dayCount),
    carbsG: round(summed.carbsG / dayCount),
    fatG: round(summed.fatG / dayCount),
  };

  // Averaged over the days a goal actually applied, so adding an untargeted day
  // does not drag the target down.
  const targets: MacroTotals | null =
    summed.daysWithGoal === 0
      ? null
      : {
          calories: round(summed.targetCalories / summed.daysWithGoal),
          proteinG: round(summed.targetProtein / summed.daysWithGoal),
          carbsG: round(summed.targetCarbs / summed.daysWithGoal),
          fatG: round(summed.targetFat / summed.daysWithGoal),
        };

  return {
    daily: rows.map((row) => ({
      date: row.date,
      actual: toTotals(row),
      target:
        row.calorie_target === null
          ? null
          : {
              calories: row.calorie_target,
              proteinG: row.protein_target ?? 0,
              carbsG: row.carbs_target ?? 0,
              fatG: row.fat_target ?? 0,
            },
    })),
    averages,
    targets,
    progress: {
      calories: ratio(averages.calories, targets?.calories),
      proteinG: ratio(averages.proteinG, targets?.proteinG),
      carbsG: ratio(averages.carbsG, targets?.carbsG),
      fatG: ratio(averages.fatG, targets?.fatG),
    },
  };
}

/** The dashboard, in one request. */
export async function getDailySummary(
  userId: UserId,
  date: string,
  tz: string,
): Promise<DailySummary> {
  const [goal, rows, mealsToday] = await Promise.all([
    findActiveGoal(userId, date),
    dailyRows(userId, date, date, tz),
    // Same timezone-aware bounds as the aggregate above, so the listed meals and
    // the totals beside them can never disagree.
    entryRepo.listEntriesForLocalDay(userId, date, tz),
  ]);

  const today = rows[0];
  const consumed: MacroTotals = today ? toTotals(today) : emptyTotals();

  const byMealType = Object.fromEntries(MEAL_TYPES.map((meal) => [meal, emptyTotals()])) as Record<
    MealType,
    MacroTotals
  >;

  for (const row of mealsToday) {
    const bucket = byMealType[row.mealType];
    bucket.calories = round(bucket.calories + row.calories);
    bucket.proteinG = round(bucket.proteinG + row.proteinG);
    bucket.carbsG = round(bucket.carbsG + row.carbsG);
    bucket.fatG = round(bucket.fatG + row.fatG);
  }

  return {
    date,
    timeZone: tz,
    goal,
    hasGoal: goal !== null,
    consumed,
    remainingCalories: goal === null ? null : round(goal.dailyCalories - consumed.calories),
    progress: {
      calories: ratio(consumed.calories, goal?.dailyCalories),
      proteinG: ratio(consumed.proteinG, goal?.proteinG),
      carbsG: ratio(consumed.carbsG, goal?.carbsG),
      fatG: ratio(consumed.fatG, goal?.fatG),
    },
    mealsToday: mealsToday.map(toFoodEntryDto),
    byMealType,
  };
}

// --- helpers ------------------------------------------------------------------

function emptyTotals(): MacroTotals {
  return { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Null when there is no target, rather than a misleading 0 or Infinity. */
function ratio(actual: number, target: number | undefined | null): number | null {
  if (target === undefined || target === null || target <= 0) return null;
  return round(actual / target);
}

function countDaysInclusive(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  const days = Math.round((end - start) / 86_400_000) + 1;

  if (!Number.isFinite(days) || days < 1) {
    logger.warn({ from, to }, "Invalid report range; defaulting day count to 1");
    return 1;
  }
  return days;
}
