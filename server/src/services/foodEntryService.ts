import {
  buildPage,
  pageOffset,
  type FoodEntryCreate,
  type FoodEntryDto,
  type FoodEntryQuery,
  type FoodEntryUpdate,
  type Page,
} from "@healthify/shared";
import { EntryNotFoundError, ValidationError } from "../errors/AppError.js";
import * as repo from "../repositories/foodEntryRepository.js";
import * as imageRepo from "../repositories/imageRepository.js";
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

/**
 * Refuses an `imageId` the caller does not own.
 *
 * `imageId` is one of the few fields a client may set that references another
 * row, and without this check any user could point their entry at any other
 * user's upload — reading a stranger's extraction and stored photo URL through
 * their own entry. The schema validates that it is a UUID; only a database
 * lookup can say whose it is.
 *
 * Reported as a validation failure on the field rather than a 403, for the same
 * reason a foreign entry returns 404: confirming that an id exists but belongs
 * to somebody else leaks the id space.
 */
async function resolveOwnedImage(userId: UserId, imageId: string | null) {
  if (imageId === null) return null;

  const image = await imageRepo.findImageById(userId, imageId);
  if (image === undefined) {
    throw new ValidationError([{ field: "imageId", message: "Unknown image." }]);
  }
  return image;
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
 *
 * When the caller does not state a provenance and the entry is attached to an
 * extraction the user owns, it is **derived** as `AI_IMAGE` with that
 * extraction's confidence. Deriving it from a verified row rather than
 * accepting a claim is what makes "how much of this data did the model
 * produce?" an answerable question: a client cannot mark a hand-typed meal as
 * AI-extracted, and cannot launder an AI-extracted one into looking manual.
 */
export async function createEntry(
  userId: UserId,
  input: FoodEntryCreate,
  provenance?: { source: "MANUAL" | "AI_IMAGE" | "CHAT"; aiConfidence?: number | null },
): Promise<FoodEntryDto> {
  const image = await resolveOwnedImage(userId, input.imageId ?? null);

  const resolved = provenance ?? {
    source: image === null ? ("MANUAL" as const) : ("AI_IMAGE" as const),
    aiConfidence: image?.confidence ?? null,
  };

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
    source: resolved.source,
    // The database rejects a confidence score on a MANUAL entry, so this is
    // normalised rather than passed through blindly.
    aiConfidence: resolved.source === "MANUAL" ? null : (resolved.aiConfidence ?? null),
    imageId: input.imageId ?? null,
  });

  return toFoodEntryDto(row);
}

export async function updateEntry(
  userId: UserId,
  id: string,
  input: FoodEntryUpdate,
): Promise<FoodEntryDto> {
  // A PATCH can move an entry onto a different image, so it needs the same
  // ownership check as a create.
  if (input.imageId !== undefined) await resolveOwnedImage(userId, input.imageId);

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
