import { sql } from "drizzle-orm";
import { check, index, jsonb, numeric, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { MAX_CALORIES_PER_ENTRY, type Micronutrients } from "@healthify/shared";
import { entrySourceEnum, mealTypeEnum } from "./enums.js";
import { imageUploads } from "./imageUploads.js";
import { users } from "./users.js";

export const foodEntries = pgTable(
  "food_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),

    foodName: text("food_name").notNull(),
    mealType: mealTypeEnum("meal_type").notNull(),

    quantity: numeric("quantity", { precision: 8, scale: 2, mode: "number" }).notNull(),
    unit: text("unit").notNull(),

    calories: numeric("calories", { precision: 8, scale: 2, mode: "number" }).notNull(),
    proteinG: numeric("protein_g", { precision: 8, scale: 2, mode: "number" }).notNull().default(0),
    carbsG: numeric("carbs_g", { precision: 8, scale: 2, mode: "number" }).notNull().default(0),
    fatG: numeric("fat_g", { precision: 8, scale: 2, mode: "number" }).notNull().default(0),

    /** Keys constrained to the shared catalog; see shared/src/micronutrients.ts. */
    micronutrients: jsonb("micronutrients").$type<Micronutrients>().notNull().default({}),

    /**
     * `timestamptz`. Reports bucket days with `AT TIME ZONE $tz` rather than in
     * UTC, because a meal logged at 23:30 in Kolkata belongs to that day, not
     * the next one.
     */
    consumedAt: timestamp("consumed_at", { withTimezone: true }).notNull(),

    source: entrySourceEnum("source").notNull().default("MANUAL"),
    aiConfidence: numeric("ai_confidence", { precision: 3, scale: 2, mode: "number" }),

    imageId: uuid("image_id").references(() => imageUploads.id, { onDelete: "set null" }),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // The two access patterns the app actually has: a user's entries over a
    // date range, and the same filtered to one meal type. Both list endpoints
    // sort by consumed_at descending, so the index carries the ordering too.
    index("ix_food_entries_user_consumed").on(table.userId, table.consumedAt.desc()),
    index("ix_food_entries_user_meal_consumed").on(
      table.userId,
      table.mealType,
      table.consumedAt.desc(),
    ),

    check("food_entries_name_not_blank", sql`length(btrim(${table.foodName})) > 0`),
    check("food_entries_unit_not_blank", sql`length(btrim(${table.unit})) > 0`),
    check("food_entries_quantity_positive", sql`${table.quantity} > 0`),
    check(
      "food_entries_calories_range",
      // sql.raw, not interpolation: a plain `${MAX_CALORIES_PER_ENTRY}` is
      // treated as a bind parameter and drizzle-kit emits a literal `$1` into
      // the migration, producing a constraint that cannot be created.
      sql`${table.calories} >= 0 AND ${table.calories} <= ${sql.raw(String(MAX_CALORIES_PER_ENTRY))}`,
    ),
    check("food_entries_protein_non_negative", sql`${table.proteinG} >= 0`),
    check("food_entries_carbs_non_negative", sql`${table.carbsG} >= 0`),
    check("food_entries_fat_non_negative", sql`${table.fatG} >= 0`),
    check(
      "food_entries_ai_confidence_range",
      sql`${table.aiConfidence} IS NULL OR (${table.aiConfidence} >= 0 AND ${table.aiConfidence} <= 1)`,
    ),
    // A confidence score only means something for model-produced values, so a
    // hand-typed entry must not carry one — otherwise the UI would badge it as
    // AI-verified. The converse is deliberately NOT enforced: a chat-logged
    // entry is machine-created but often has no uncertainty to report.
    check(
      "food_entries_manual_has_no_confidence",
      sql`${table.source} <> 'MANUAL' OR ${table.aiConfidence} IS NULL`,
    ),
  ],
);

export type FoodEntryRow = typeof foodEntries.$inferSelect;
export type NewFoodEntryRow = typeof foodEntries.$inferInsert;
