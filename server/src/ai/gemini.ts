import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { MICRONUTRIENT_KEYS, type NutritionExtraction } from "@healthify/shared";
import { AiExtractionFailedError } from "../errors/AppError.js";
import { logger } from "../config/logger.js";
import { buildExtractionPrompt } from "./prompts.js";
import { parseExtractionResponse } from "./parseExtraction.js";
import type { NutritionVisionProvider } from "./types.js";

/**
 * Nutrition extraction on Gemini.
 *
 * Two layers of schema, doing two different jobs:
 *
 * 1. `RESPONSE_SCHEMA` below is sent to Gemini so it constrains its own
 *    decoding. This gets well-formed JSON back the great majority of the time.
 * 2. `nutritionExtractionSchema` validates what actually arrived. This is the
 *    one that matters. A constrained decode still permits `calories: -40`, a
 *    confidence of 3, or a `sodium` key that should be `sodium_mg` — all
 *    schema-valid and all unusable. The provider's contract is that it returns
 *    validated data or throws, so nothing unchecked can reach the form.
 *
 * Asking the model nicely is not a validation strategy; it is a way to make
 * validation succeed more often.
 */

const REQUEST_TIMEOUT_MS = 60_000;

/**
 * Gemini's response schema. `snake_case` because that is what the prompt uses
 * and mixing the two invites the model to guess; the mapping to the
 * application's camelCase happens in one place below.
 *
 * `micronutrients` is declared with explicit per-key properties rather than a
 * free-form object: it constrains the model to the catalog at decode time,
 * which is a far better failure mode than a rejected extraction after the call
 * has been paid for.
 */
const RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    food_name: { type: Type.STRING, description: "The dish or product name" },
    extraction_type: {
      type: Type.STRING,
      enum: ["LABEL", "ESTIMATE"],
      description: "LABEL when read from a printed panel, ESTIMATE when judged from a photo",
    },
    quantity: { type: Type.NUMBER, description: "Portion amount, greater than zero" },
    unit: { type: Type.STRING, description: "Unit of the portion, e.g. g, ml, plate, bowl" },
    calories: { type: Type.NUMBER },
    protein_g: { type: Type.NUMBER },
    carbs_g: { type: Type.NUMBER },
    fat_g: { type: Type.NUMBER },
    micronutrients: {
      type: Type.OBJECT,
      description: "Only nutrients actually known. Omit the rest.",
      properties: Object.fromEntries(MICRONUTRIENT_KEYS.map((key) => [key, { type: Type.NUMBER }])),
    },
    confidence: { type: Type.NUMBER, description: "Honest probability from 0 to 1" },
    notes: { type: Type.STRING, description: "One sentence naming the key assumption" },
  },
  required: [
    "food_name",
    "extraction_type",
    "quantity",
    "unit",
    "calories",
    "protein_g",
    "carbs_g",
    "fat_g",
    "confidence",
  ],
};

export class GeminiVisionProvider implements NutritionVisionProvider {
  readonly name = "gemini" as const;

  private readonly client: GoogleGenAI;
  private readonly model: string;

  constructor(apiKey: string, model: string) {
    this.client = new GoogleGenAI({ apiKey });
    this.model = model;
  }

  async extractNutrition(image: Buffer, mediaType: string): Promise<NutritionExtraction> {
    const text = await this.callWithRetry(image, mediaType);
    return parseExtractionResponse(text);
  }

  /**
   * One retry, and only for failures that a retry can plausibly fix.
   *
   * Retrying a 400 or an auth failure just doubles the latency before showing
   * the same error, so those are surfaced immediately. Timeouts, rate limits
   * and 5xx are worth one more attempt.
   */
  private async callWithRetry(image: Buffer, mediaType: string): Promise<string> {
    try {
      return await this.call(image, mediaType);
    } catch (error) {
      if (!isRetryable(error)) throw asExtractionFailure(error);

      logger.warn({ err: error }, "Gemini extraction failed; retrying once");
      try {
        return await this.call(image, mediaType);
      } catch (retryError) {
        throw asExtractionFailure(retryError);
      }
    }
  }

  private async call(image: Buffer, mediaType: string): Promise<string> {
    // A hung provider must not hold an Express connection open indefinitely.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await this.client.models.generateContent({
        model: this.model,
        contents: [
          {
            role: "user",
            parts: [
              { inlineData: { mimeType: mediaType, data: image.toString("base64") } },
              { text: buildExtractionPrompt() },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          responseSchema: RESPONSE_SCHEMA,
          // Low but not zero: extraction is a reading task, not a creative one.
          temperature: 0.1,
          abortSignal: controller.signal,
        },
      });

      const text = response.text;
      if (text === undefined || text.trim() === "") {
        // An empty completion usually means a safety filter fired, which is a
        // real outcome rather than a transport failure.
        throw new AiExtractionFailedError(
          "The model returned no result for this image. Try a clearer photo, or enter the values manually.",
        );
      }

      return text;
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Transport-ish failures worth one more attempt. */
function isRetryable(error: unknown): boolean {
  // A validation refusal is deterministic; retrying it wastes a call.
  if (error instanceof AiExtractionFailedError) return false;

  const status = (error as { status?: unknown })?.status;
  if (typeof status === "number") return status === 429 || status >= 500;

  const message = error instanceof Error ? error.message.toLowerCase() : "";
  return (
    message.includes("timeout") ||
    message.includes("aborted") ||
    message.includes("network") ||
    message.includes("fetch failed") ||
    message.includes("econnreset")
  );
}

/**
 * Everything the client is allowed to learn about a provider failure.
 *
 * Provider errors can carry the request URL and fragments of the payload; an
 * API key has ended up in a stack trace before. The detail goes to the log,
 * where it is useful, and the caller gets a sentence naming what to do next.
 */
function asExtractionFailure(error: unknown): AiExtractionFailedError {
  if (error instanceof AiExtractionFailedError) return error;

  logger.error({ err: error }, "Gemini extraction failed");
  return new AiExtractionFailedError();
}
