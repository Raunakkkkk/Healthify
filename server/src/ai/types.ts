import type { NutritionExtraction } from "@healthify/shared";

/**
 * What a vision provider must do, and nothing more.
 *
 * The interface takes decoded bytes and returns validated nutrition. It has no
 * knowledge of HTTP, of the database, or of who is asking — which is what makes
 * the mock a genuine substitute for Gemini rather than a special case the
 * service has to know about.
 */
export interface NutritionVisionProvider {
  /** Which implementation this is; echoed to the client so "mock" is never mistaken for real. */
  readonly name: "mock" | "gemini";

  /**
   * @param image     Decoded, re-encoded, size-bounded image bytes.
   * @param mediaType The MIME type of those bytes, already on the allow-list.
   *
   * Implementations throw `AiExtractionFailedError` when they cannot produce a
   * result that satisfies `nutritionExtractionSchema`. They never return
   * partial or unvalidated data.
   */
  extractNutrition(image: Buffer, mediaType: string): Promise<NutritionExtraction>;
}
