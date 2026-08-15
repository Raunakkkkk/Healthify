import { nutritionExtractionSchema, type NutritionExtraction } from "@healthify/shared";
import { AiExtractionFailedError } from "../errors/AppError.js";
import { logger } from "../config/logger.js";

/**
 * Turning a model's reply into validated nutrition, or refusing it.
 *
 * Separated from the Gemini client so this can be tested exhaustively without a
 * network call or an API key — which matters, because this is where the
 * interesting failures live. A constrained decode still permits negative
 * calories, a confidence of 3, and a `sodium` key that should be `sodium_mg`:
 * all well-formed, all wrong, and all caught here.
 *
 * The model's field names are snake_case, matching the prompt. The mapping to
 * the application's camelCase happens once, here.
 */

/** The model's reply before validation. Every field is untrusted. */
interface RawExtraction {
  food_name?: unknown;
  extraction_type?: unknown;
  quantity?: unknown;
  unit?: unknown;
  calories?: unknown;
  protein_g?: unknown;
  carbs_g?: unknown;
  fat_g?: unknown;
  micronutrients?: unknown;
  confidence?: unknown;
  notes?: unknown;
}

/** The sentinel the prompt asks for instead of inventing a meal. */
const NO_FOOD_SENTINEL = "NO_FOOD_DETECTED";

const EXPECTED_KEYS = new Set([
  "food_name",
  "extraction_type",
  "quantity",
  "unit",
  "calories",
  "protein_g",
  "carbs_g",
  "fat_g",
  "micronutrients",
  "confidence",
  "notes",
]);

/**
 * Unknown top-level keys are dropped, not fatal — but they are logged.
 *
 * The mapping below is an explicit allow-list, so an extra key the model
 * volunteers (`sodium_percent_dv`, `serving_count`) cannot reach the schema and
 * has no way to affect the result. Failing the whole extraction over one would
 * be brittle: models add fields, and a user does not care.
 *
 * Silence would be worse though. An extra key is the first visible sign that
 * the prompt and this parser have drifted apart, and that signal is worth
 * having in the logs long before it becomes a missing field instead of a spare
 * one.
 *
 * Unknown *micronutrient* keys are a different matter and are rejected outright
 * — those carry values that would otherwise be lost or, worse, split a report
 * row in two.
 */
function warnAboutUnexpectedKeys(raw: object): void {
  const unexpected = Object.keys(raw).filter((key) => !EXPECTED_KEYS.has(key));
  if (unexpected.length > 0) {
    logger.warn({ unexpected }, "Model returned fields the extraction parser does not read");
  }
}

export function parseExtractionResponse(text: string): NutritionExtraction {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    logger.warn({ preview: text.slice(0, 200) }, "Model returned text that is not JSON");
    throw new AiExtractionFailedError();
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    logger.warn({ preview: text.slice(0, 200) }, "Model returned JSON that is not an object");
    throw new AiExtractionFailedError();
  }

  warnAboutUnexpectedKeys(parsed);

  const raw = parsed as RawExtraction;

  // A specific, actionable outcome rather than a generic failure: the user
  // photographed something that is not food, and telling them so is more use
  // than "extraction failed".
  if (raw.food_name === NO_FOOD_SENTINEL) {
    throw new AiExtractionFailedError(
      "No food or nutrition label was found in that image. Try a photo of the meal or the packaging.",
    );
  }

  const result = nutritionExtractionSchema.safeParse({
    foodName: raw.food_name,
    extractionType: raw.extraction_type,
    quantity: raw.quantity,
    unit: raw.unit,
    calories: raw.calories,
    proteinG: raw.protein_g,
    carbsG: raw.carbs_g,
    fatG: raw.fat_g,
    micronutrients: raw.micronutrients ?? {},
    confidence: raw.confidence,
    notes: raw.notes ?? null,
  });

  if (!result.success) {
    // Logged in full, because a rejection here is the signal that the prompt
    // and the schema have drifted apart. Never returned to the client, which
    // gets an actionable sentence instead of a Zod dump.
    logger.warn(
      { issues: result.error.issues, raw },
      "Model output failed validation and was rejected",
    );
    throw new AiExtractionFailedError();
  }

  return result.data;
}
