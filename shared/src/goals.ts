import { z } from "zod";
import { isoDateSchema } from "./entries.js";
import { paginationQuerySchema } from "./pagination.js";

/**
 * Goals are date-ranged. `endDate: null` means open-ended — the current goal.
 * The database guarantees that at most one goal covers any given day for a
 * user, so "the target in force on date X" always has exactly one answer.
 */

const MAX_DAILY_CALORIES = 20_000;
const MAX_MACRO_GRAMS = 2000;

export const goalCreateSchema = z
  .object({
    dailyCalories: z
      .number({ invalid_type_error: "Daily calories must be a number" })
      .finite()
      .positive("Daily calories must be greater than zero")
      .max(MAX_DAILY_CALORIES, "Daily calories looks too large"),
    proteinG: z
      .number()
      .finite()
      .min(0, "Protein cannot be negative")
      .max(MAX_MACRO_GRAMS)
      .default(0),
    carbsG: z
      .number()
      .finite()
      .min(0, "Carbohydrates cannot be negative")
      .max(MAX_MACRO_GRAMS)
      .default(0),
    fatG: z.number().finite().min(0, "Fat cannot be negative").max(MAX_MACRO_GRAMS).default(0),
    targetWeightKg: z
      .number()
      .finite()
      .positive("Target weight must be greater than zero")
      .max(500, "Target weight looks too large")
      .nullable()
      .optional(),
    startDate: isoDateSchema,
    endDate: isoDateSchema.nullable().optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.endDate === null || value.endDate === undefined || value.endDate >= value.startDate,
    { message: "End date must be on or after the start date", path: ["endDate"] },
  );

export type GoalCreate = z.output<typeof goalCreateSchema>;

/**
 * Declared separately rather than as `.partial()` of the create schema, because
 * a `ZodEffects` (what `.refine()` produces) has no `.partial()`. The ordering
 * rule is re-stated so a PATCH that moves only one boundary is still checked.
 */
export const goalUpdateSchema = z
  .object({
    dailyCalories: goalCreateSchema.innerType().shape.dailyCalories.optional(),
    proteinG: z.number().finite().min(0).max(MAX_MACRO_GRAMS).optional(),
    carbsG: z.number().finite().min(0).max(MAX_MACRO_GRAMS).optional(),
    fatG: z.number().finite().min(0).max(MAX_MACRO_GRAMS).optional(),
    targetWeightKg: z.number().finite().positive().max(500).nullable().optional(),
    startDate: isoDateSchema.optional(),
    endDate: isoDateSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update")
  .refine(
    (value) =>
      value.startDate === undefined ||
      value.endDate === undefined ||
      value.endDate === null ||
      value.endDate >= value.startDate,
    { message: "End date must be on or after the start date", path: ["endDate"] },
  );

export type GoalUpdate = z.output<typeof goalUpdateSchema>;

export const goalQuerySchema = paginationQuerySchema;
export type GoalQuery = z.output<typeof goalQuerySchema>;

/** `GET /goals/active?date=` — defaults to today in the request's timezone. */
export const activeGoalQuerySchema = z.object({
  date: isoDateSchema.optional(),
});
export type ActiveGoalQuery = z.output<typeof activeGoalQuerySchema>;

export interface GoalDto {
  id: string;
  dailyCalories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  targetWeightKg: number | null;
  startDate: string;
  endDate: string | null;
  createdAt: string;
  updatedAt: string;
}
