import { and, eq } from "drizzle-orm";
import type { NutritionExtraction } from "@healthify/shared";
import { getDb } from "../db/client.js";
import { imageUploads, type ImageUploadRow } from "../db/schema/index.js";
import type { Executor, UserId } from "./types.js";

export interface NewImageUpload {
  url: string | null;
  cloudinaryPublicId: string | null;
  extraction: NutritionExtraction;
  confidence: number | null;
}

export async function insertImageUpload(
  userId: UserId,
  values: NewImageUpload,
  db: Executor = getDb(),
): Promise<ImageUploadRow> {
  const [row] = await db
    .insert(imageUploads)
    .values({
      userId,
      url: values.url,
      cloudinaryPublicId: values.cloudinaryPublicId,
      extraction: values.extraction,
      confidence: values.confidence,
    })
    .returning();

  if (row === undefined) throw new Error("Insert returned no image upload row.");
  return row;
}

/**
 * Scoped by owner, like every other read here — which is why a food entry
 * cannot be created against somebody else's image id.
 */
export async function findImageById(
  userId: UserId,
  id: string,
  db: Executor = getDb(),
): Promise<ImageUploadRow | undefined> {
  const [row] = await db
    .select()
    .from(imageUploads)
    .where(and(eq(imageUploads.id, id), eq(imageUploads.userId, userId)))
    .limit(1);

  return row;
}
