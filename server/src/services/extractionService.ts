import type { ExtractionResultDto } from "@healthify/shared";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { getVisionProvider } from "../ai/index.js";
import { validateAndNormaliseImage } from "../lib/imageValidation.js";
import * as imageRepo from "../repositories/imageRepository.js";
import * as storage from "./imageStorageService.js";
import type { UserId } from "../repositories/types.js";

/**
 * Turning a photo into a *draft* the user reviews.
 *
 * **This module cannot create a food entry.** It has no import of
 * `foodEntryRepository` and no access to one, so "extraction never writes an
 * entry" is a property of the dependency graph rather than a rule someone has
 * to remember. A comment saying it does not is worth much less than not being
 * able to.
 *
 * The result pre-fills an editable form, and the user saves through the
 * ordinary create endpoint like any other meal. That is what keeps the model
 * advisory: it proposes, and a person commits.
 *
 * Order of operations is deliberate. Validation runs before the provider, so a
 * hostile or malformed upload never reaches a model and never costs an API
 * call. Storage runs after, so a Cloudinary outage cannot stop a user from
 * logging their lunch.
 */
export async function extractNutritionFromImage(
  userId: UserId,
  upload: { buffer: Buffer; mimetype: string },
): Promise<ExtractionResultDto> {
  const image = await validateAndNormaliseImage(
    upload.buffer,
    upload.mimetype,
    env.AI_MAX_IMAGE_MB,
  );

  logger.debug(
    {
      originalBytes: upload.buffer.byteLength,
      normalisedBytes: image.buffer.byteLength,
      width: image.width,
      height: image.height,
      resized: image.resized,
    },
    "Image normalised for extraction",
  );

  const provider = getVisionProvider();
  const extraction = await provider.extractNutrition(image.buffer, image.mediaType);

  // The normalised bytes are stored, not the original: they carry no EXIF, so
  // the photo's GPS coordinates are not archived along with the meal.
  const stored = await storage.storeImage(image.buffer);

  const row = await imageRepo.insertImageUpload(userId, {
    url: stored?.url ?? null,
    cloudinaryPublicId: stored?.publicId ?? null,
    extraction,
    confidence: extraction.confidence,
  });

  logger.info(
    {
      provider: provider.name,
      extractionType: extraction.extractionType,
      confidence: extraction.confidence,
      stored: stored !== null,
    },
    "Nutrition extracted from image",
  );

  return {
    extraction,
    image: { id: row.id, url: row.url },
    provider: provider.name,
  };
}
