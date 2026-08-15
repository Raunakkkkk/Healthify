import { sql } from "drizzle-orm";
import { check, date, index, numeric, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./users.js";

/**
 * Goals are date-ranged rather than one-per-user, because targets change: a
 * user cutting in January and maintaining in March should see each week
 * measured against the target that was actually in force.
 *
 * `end_date IS NULL` means open-ended — the current goal, with no planned end.
 *
 * Exactly one goal may apply on any given day. That is enforced by a Postgres
 * EXCLUDE constraint added in the migration (Drizzle has no builder for it),
 * so overlapping ranges are impossible at the storage layer rather than merely
 * checked in a service that a future code path might bypass.
 */
export const healthGoals = pgTable(
  "health_goals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),

    dailyCalories: numeric("daily_calories", { precision: 7, scale: 2, mode: "number" }).notNull(),
    proteinG: numeric("protein_g", { precision: 7, scale: 2, mode: "number" }).notNull().default(0),
    carbsG: numeric("carbs_g", { precision: 7, scale: 2, mode: "number" }).notNull().default(0),
    fatG: numeric("fat_g", { precision: 7, scale: 2, mode: "number" }).notNull().default(0),
    targetWeightKg: numeric("target_weight_kg", { precision: 6, scale: 2, mode: "number" }),

    startDate: date("start_date").notNull(),
    endDate: date("end_date"),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Resolving "the goal in force on date X" scans by user and orders by
    // start_date descending; this index serves that directly.
    index("ix_health_goals_user_start").on(table.userId, table.startDate.desc()),

    check("health_goals_calories_positive", sql`${table.dailyCalories} > 0`),
    check("health_goals_protein_non_negative", sql`${table.proteinG} >= 0`),
    check("health_goals_carbs_non_negative", sql`${table.carbsG} >= 0`),
    check("health_goals_fat_non_negative", sql`${table.fatG} >= 0`),
    check(
      "health_goals_weight_positive",
      sql`${table.targetWeightKg} IS NULL OR ${table.targetWeightKg} > 0`,
    ),
    check(
      "health_goals_range_ordered",
      sql`${table.endDate} IS NULL OR ${table.endDate} >= ${table.startDate}`,
    ),
  ],
);

export type HealthGoalRow = typeof healthGoals.$inferSelect;
export type NewHealthGoalRow = typeof healthGoals.$inferInsert;
