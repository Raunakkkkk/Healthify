import { z } from "zod";

/**
 * Domain enums, declared once and used by the database schema, the API
 * validation layer, and the client. The database column type is generated from
 * these exact values, so adding a variant here and forgetting the migration is
 * a type error rather than a runtime insert failure.
 *
 * Values are uppercase to keep enum members visually distinct from the display
 * strings beside them — `MEAL_TYPE_LABELS` owns anything a user reads.
 */

export const MEAL_TYPES = ["BREAKFAST", "LUNCH", "DINNER", "SNACK"] as const;
export type MealType = (typeof MEAL_TYPES)[number];
export const mealTypeSchema = z.enum(MEAL_TYPES);

export const MEAL_TYPE_LABELS: Record<MealType, string> = {
  BREAKFAST: "Breakfast",
  LUNCH: "Lunch",
  DINNER: "Dinner",
  SNACK: "Snack",
};

/**
 * How an entry came to exist. Worth persisting rather than inferring: the UI
 * badges AI-derived entries differently, and it makes "how much of this data
 * did the model produce?" an answerable question.
 */
export const ENTRY_SOURCES = ["MANUAL", "AI_IMAGE", "CHAT"] as const;
export type EntrySource = (typeof ENTRY_SOURCES)[number];
export const entrySourceSchema = z.enum(ENTRY_SOURCES);

export const CHAT_ROLES = ["USER", "ASSISTANT"] as const;
export type ChatRole = (typeof CHAT_ROLES)[number];
export const chatRoleSchema = z.enum(CHAT_ROLES);

/**
 * Whether the model read printed values off a nutrition label or estimated a
 * plate. These carry completely different trust levels, so the UI has to say
 * which happened — which means the distinction must exist in the data, not just
 * in the copy.
 */
export const EXTRACTION_TYPES = ["LABEL", "ESTIMATE"] as const;
export type ExtractionType = (typeof EXTRACTION_TYPES)[number];
export const extractionTypeSchema = z.enum(EXTRACTION_TYPES);

/** Guards against a model returning a plausible-looking but absurd figure. */
export const MAX_CALORIES_PER_ENTRY = 5000;
