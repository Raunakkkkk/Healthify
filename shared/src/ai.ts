import { z } from "./zod.js";
import { micronutrientsSchema } from "./micronutrients.js";
import { extractionTypeSchema, MAX_CALORIES_PER_ENTRY } from "./nutrition.js";

/**
 * The nutrition-extraction contract.
 *
 * This schema is the boundary between a language model and the rest of the
 * application. A model returns text that *looks* like JSON; everything
 * downstream — the form, the database, the reports — assumes numbers with
 * meaning. This is where the one becomes the other, or the request fails.
 *
 * It is deliberately stricter than "did it parse". A model that answers
 * `{"calories": -40}` or invents a `sodium` key has produced valid JSON and
 * unusable data, and both must be rejected here rather than surfaced as a
 * plausible-looking suggestion.
 */

/** What the browser may upload. Anything else is refused before the model runs. */
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type AllowedImageType = (typeof ALLOWED_IMAGE_TYPES)[number];

export function isAllowedImageType(value: string): value is AllowedImageType {
  return (ALLOWED_IMAGE_TYPES as readonly string[]).includes(value);
}

/**
 * Gemini processes images in 768px tiles; beyond roughly 1568px on the longest
 * edge, extra pixels cost tokens and latency without adding detail the model
 * can use.
 */
export const MAX_IMAGE_EDGE_PX = 1568;

/** Bounds that reject nonsense without rejecting real food. Mirrors the entry schema. */
const MAX_QUANTITY = 10_000;
const MAX_MACRO_GRAMS = 2000;

const extractedNumber = (max: number, label: string) =>
  z
    .number({ invalid_type_error: `${label} must be a number` })
    .finite(`${label} must be a finite number`)
    .min(0, `${label} cannot be negative`)
    .max(max, `${label} is implausible`);

/**
 * The structured output a provider must produce.
 *
 * `.strict()` because an extra key means the model answered a question that was
 * not asked, and silently dropping it hides that the prompt and the schema have
 * drifted apart.
 */
export const nutritionExtractionSchema = z
  .object({
    /** What the model believes it is looking at. */
    foodName: z.string().trim().min(1, "The model returned no food name").max(200),

    /**
     * LABEL — values read verbatim off a printed nutrition label.
     * ESTIMATE — values guessed from a photo of food.
     *
     * These carry entirely different trust levels, so the distinction lives in
     * the data rather than only in the wording shown to the user.
     */
    extractionType: extractionTypeSchema,

    quantity: z
      .number({ invalid_type_error: "Quantity must be a number" })
      .finite()
      .positive("Quantity must be greater than zero")
      .max(MAX_QUANTITY, "Quantity is implausible"),
    unit: z.string().trim().min(1, "The model returned no unit").max(32),

    calories: extractedNumber(MAX_CALORIES_PER_ENTRY, "Calories"),
    proteinG: extractedNumber(MAX_MACRO_GRAMS, "Protein").default(0),
    carbsG: extractedNumber(MAX_MACRO_GRAMS, "Carbohydrates").default(0),
    fatG: extractedNumber(MAX_MACRO_GRAMS, "Fat").default(0),

    /** Canonical keys only. An invented key fails the whole extraction. */
    micronutrients: micronutrientsSchema,

    /**
     * The model's own confidence, 0–1.
     *
     * Kept because the UI shows it and because a low-confidence estimate that
     * the user accepts unchanged is worth being able to find later. It is never
     * used to decide whether to save — the user decides that.
     */
    confidence: z
      .number({ invalid_type_error: "Confidence must be a number" })
      .min(0, "Confidence cannot be negative")
      .max(1, "Confidence cannot exceed 1"),

    /** Free text shown beside the values, e.g. "portion size assumed to be one bowl". */
    notes: z.string().trim().max(500).nullable().default(null),
  })
  .strict();

export type NutritionExtraction = z.output<typeof nutritionExtractionSchema>;

/**
 * What `POST /ai/extract-nutrition` returns.
 *
 * Note what is absent: an entry id. Extraction never writes a food entry. The
 * response is a *draft* that pre-fills an editable form, and the user saves it
 * explicitly through the ordinary create endpoint.
 */
export interface ExtractionResultDto {
  extraction: NutritionExtraction;
  /** The stored image, or null when Cloudinary is not configured. */
  image: {
    id: string;
    url: string | null;
  } | null;
  /** Which provider answered — "mock" runs offline and is the default. */
  provider: "mock" | "gemini";
}
