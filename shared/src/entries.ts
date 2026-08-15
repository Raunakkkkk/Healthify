import { z } from "zod";
import { micronutrientsSchema, type Micronutrients } from "./micronutrients.js";
import { mealTypeSchema, MAX_CALORIES_PER_ENTRY } from "./nutrition.js";
import { paginationQuerySchema } from "./pagination.js";
import type { EntrySource, MealType } from "./nutrition.js";

/**
 * The food-entry contract, declared once.
 *
 * The API validates requests with these schemas and the web client uses the
 * same objects to drive its forms, so a rule like "calories cannot exceed 5000"
 * is written in exactly one place and cannot drift between the two.
 */

/** Bounds chosen to reject nonsense without rejecting real food. */
const MAX_QUANTITY = 10_000;
const MAX_MACRO_GRAMS = 2000;

const nonNegative = (max: number, label: string) =>
  z
    .number({ invalid_type_error: `${label} must be a number` })
    .finite(`${label} must be a finite number`)
    .min(0, `${label} cannot be negative`)
    .max(max, `${label} looks too large`);

/**
 * Accepts an ISO date or date-time and yields a Date.
 *
 * `new Date("nonsense")` produces an Invalid Date rather than throwing, which
 * would then be inserted as NULL — so validity is checked explicitly here.
 */
export const isoDateTimeSchema = z
  .string()
  .min(1, "A date is required")
  .refine((value) => !Number.isNaN(Date.parse(value)), "Must be a valid ISO-8601 date")
  .transform((value) => new Date(value));

/** A calendar date with no time component, e.g. `2026-08-15`. */
export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Must be a date in YYYY-MM-DD format")
  .refine((value) => !Number.isNaN(Date.parse(value)), "Must be a real calendar date");

/**
 * Fields a client is allowed to set when creating an entry.
 *
 * `strict()` matters: the previous implementation spread `req.body` straight
 * into the insert, so a client could set `userId`, `source` or `aiConfidence`
 * on its own entry. Anything not listed here is now rejected outright rather
 * than silently ignored, so a misspelled field is a visible error.
 */
export const foodEntryCreateSchema = z
  .object({
    foodName: z.string().trim().min(1, "Food name is required").max(200, "Food name is too long"),
    mealType: mealTypeSchema,
    quantity: z
      .number({ invalid_type_error: "Quantity must be a number" })
      .finite()
      .positive("Quantity must be greater than zero")
      .max(MAX_QUANTITY, "Quantity looks too large"),
    unit: z.string().trim().min(1, "Unit is required").max(32, "Unit is too long"),
    calories: nonNegative(MAX_CALORIES_PER_ENTRY, "Calories"),
    proteinG: nonNegative(MAX_MACRO_GRAMS, "Protein").default(0),
    carbsG: nonNegative(MAX_MACRO_GRAMS, "Carbohydrates").default(0),
    fatG: nonNegative(MAX_MACRO_GRAMS, "Fat").default(0),
    micronutrients: micronutrientsSchema,
    consumedAt: isoDateTimeSchema,
    /** Set only by the AI and chat flows; a client cannot forge one. */
    imageId: z.string().uuid("Must be a valid image id").nullable().optional(),
  })
  .strict();

export type FoodEntryCreateInput = z.input<typeof foodEntryCreateSchema>;
export type FoodEntryCreate = z.output<typeof foodEntryCreateSchema>;

/** Every field optional, but at least one required — an empty PATCH is a mistake. */
export const foodEntryUpdateSchema = foodEntryCreateSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update");

export type FoodEntryUpdate = z.output<typeof foodEntryUpdateSchema>;

export const foodEntrySortSchema = z.enum(["consumedAt", "-consumedAt", "calories", "-calories"]);
export type FoodEntrySort = z.infer<typeof foodEntrySortSchema>;

export const foodEntryQuerySchema = paginationQuerySchema
  .extend({
    /** Inclusive lower bound on `consumedAt`. */
    from: isoDateTimeSchema.optional(),
    /** Inclusive upper bound on `consumedAt`. */
    to: isoDateTimeSchema.optional(),
    mealType: mealTypeSchema.optional(),
    search: z.string().trim().min(1).max(200).optional(),
    sort: foodEntrySortSchema.default("-consumedAt"),
  })
  .refine((value) => value.from === undefined || value.to === undefined || value.from <= value.to, {
    message: "`from` must be on or before `to`",
    path: ["from"],
  });

export type FoodEntryQuery = z.output<typeof foodEntryQuerySchema>;

/** What the API returns. Dates are ISO strings; JSON has no Date type. */
export interface FoodEntryDto {
  id: string;
  foodName: string;
  mealType: MealType;
  quantity: number;
  unit: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  micronutrients: Micronutrients;
  consumedAt: string;
  source: EntrySource;
  aiConfidence: number | null;
  imageId: string | null;
  createdAt: string;
  updatedAt: string;
}
