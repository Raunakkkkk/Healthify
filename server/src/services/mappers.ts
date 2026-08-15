import type { FoodEntryDto, GoalDto, Micronutrients, UserDto } from "@healthify/shared";
import type { FoodEntryRow, HealthGoalRow, UserRow } from "../db/schema/index.js";

/**
 * Row-to-DTO mapping, in one place.
 *
 * Explicit rather than returning rows directly, for two reasons: `passwordHash`
 * must never reach a response, and the wire format uses ISO strings because
 * JSON has no Date type. A `res.json(row)` anywhere else would leak the first
 * and produce an inconsistent shape for the second.
 */

export function toUserDto(row: UserRow): UserDto {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    createdAt: row.createdAt.toISOString(),
    // passwordHash is deliberately absent, and adding it would be a type error.
  };
}

export function toFoodEntryDto(row: FoodEntryRow): FoodEntryDto {
  return {
    id: row.id,
    foodName: row.foodName,
    mealType: row.mealType,
    quantity: row.quantity,
    unit: row.unit,
    calories: row.calories,
    proteinG: row.proteinG,
    carbsG: row.carbsG,
    fatG: row.fatG,
    micronutrients: (row.micronutrients ?? {}) as Micronutrients,
    consumedAt: row.consumedAt.toISOString(),
    source: row.source,
    aiConfidence: row.aiConfidence,
    imageId: row.imageId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toGoalDto(row: HealthGoalRow): GoalDto {
  return {
    id: row.id,
    dailyCalories: row.dailyCalories,
    proteinG: row.proteinG,
    carbsG: row.carbsG,
    fatG: row.fatG,
    targetWeightKg: row.targetWeightKg,
    startDate: row.startDate,
    endDate: row.endDate,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
