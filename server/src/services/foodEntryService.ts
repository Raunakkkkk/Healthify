import {
  buildPage,
  pageOffset,
  type FoodEntryCreate,
  type FoodEntryDto,
  type FoodEntryQuery,
  type FoodEntryUpdate,
  type Page,
} from "@healthify/shared";
import { EntryNotFoundError } from "../errors/AppError.js";
import * as repo from "../repositories/foodEntryRepository.js";
import type { UserId } from "../repositories/types.js";
import { toFoodEntryDto } from "./mappers.js";

/**
 * Business rules for food entries.
 *
 * No `req`/`res` here — the same functions back the REST controllers and the
 * chat assistant's tools, so a meal logged by either route goes through
 * identical validation and ownership checks.
 */

export async function listEntries(
  userId: UserId,
  query: FoodEntryQuery,
): Promise<Page<FoodEntryDto>> {
  // Both halves run against the same predicate, so `total` always describes the
  // same result set as `items`.
  const [rows, total] = await Promise.all([
    repo.listEntries(userId, query, pageOffset(query)),
    repo.countEntries(userId, query),
  ]);

  return buildPage(rows.map(toFoodEntryDto), total, query);
}

export async function getEntry(userId: UserId, id: string): Promise<FoodEntryDto> {
  const row = await repo.findEntryById(userId, id);
  if (row === undefined) throw new EntryNotFoundError();
  return toFoodEntryDto(row);
}

/**
 * `source` and `aiConfidence` are parameters of this function, never fields of
 * the request body. A client cannot mark its own entry as AI-extracted or
 * attach a confidence score, because the schema rejects unknown keys and the
 * value comes from the calling code path instead.
 */
export async function createEntry(
  userId: UserId,
  input: FoodEntryCreate,
  provenance: { source: "MANUAL" | "AI_IMAGE" | "CHAT"; aiConfidence?: number | null } = {
    source: "MANUAL",
  },
): Promise<FoodEntryDto> {
  const row = await repo.insertEntry(userId, {
    foodName: input.foodName,
    mealType: input.mealType,
    quantity: input.quantity,
    unit: input.unit,
    calories: input.calories,
    proteinG: input.proteinG,
    carbsG: input.carbsG,
    fatG: input.fatG,
    micronutrients: input.micronutrients,
    consumedAt: input.consumedAt,
    source: provenance.source,
    // The database rejects a confidence score on a MANUAL entry, so this is
    // normalised rather than passed through blindly.
    aiConfidence: provenance.source === "MANUAL" ? null : (provenance.aiConfidence ?? null),
    imageId: input.imageId ?? null,
  });

  return toFoodEntryDto(row);
}

export async function updateEntry(
  userId: UserId,
  id: string,
  input: FoodEntryUpdate,
): Promise<FoodEntryDto> {
  // Only the fields actually present are written, so a PATCH cannot blank out
  // values the caller never mentioned.
  const values: Parameters<typeof repo.updateEntry>[2] = {};

  if (input.foodName !== undefined) values.foodName = input.foodName;
  if (input.mealType !== undefined) values.mealType = input.mealType;
  if (input.quantity !== undefined) values.quantity = input.quantity;
  if (input.unit !== undefined) values.unit = input.unit;
  if (input.calories !== undefined) values.calories = input.calories;
  if (input.proteinG !== undefined) values.proteinG = input.proteinG;
  if (input.carbsG !== undefined) values.carbsG = input.carbsG;
  if (input.fatG !== undefined) values.fatG = input.fatG;
  if (input.micronutrients !== undefined) values.micronutrients = input.micronutrients;
  if (input.consumedAt !== undefined) values.consumedAt = input.consumedAt;
  if (input.imageId !== undefined) values.imageId = input.imageId;

  const row = await repo.updateEntry(userId, id, values);
  if (row === undefined) throw new EntryNotFoundError();
  return toFoodEntryDto(row);
}

export async function deleteEntry(userId: UserId, id: string): Promise<void> {
  const deleted = await repo.deleteEntry(userId, id);
  // An entry owned by somebody else is indistinguishable from one that does not
  // exist: a 403 here would confirm the id is real and leak the id space.
  if (!deleted) throw new EntryNotFoundError();
}
