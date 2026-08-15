import { createHash } from "node:crypto";
import { nutritionExtractionSchema, type NutritionExtraction } from "@healthify/shared";
import { logger } from "../config/logger.js";
import type { NutritionVisionProvider } from "./types.js";

/**
 * An offline vision provider, and the default one.
 *
 * The previous implementation required a locally-hosted Ollama model — a 13 GB
 * download before anybody could see the feature work, and nothing at all in CI.
 * A reviewer with no API key could not evaluate the most interesting part of
 * the application.
 *
 * So the mock is not a test double bolted on afterwards; it is a first-class
 * provider selected whenever `AI_PROVIDER` is not `gemini`. The upload path,
 * the validation, the review-before-saving flow and the persistence are all
 * identical — only the source of the numbers differs. That means the code path
 * exercised in tests and demos is the code path that runs in production.
 *
 * **Deterministic by image content.** The same photo always yields the same
 * result, keyed by a hash of the bytes. A random mock would make the tests
 * flaky and the demo untrustworthy; this way "upload this file, get this
 * answer" is a stable fact.
 */

interface MockCandidate {
  foodName: string;
  extractionType: "LABEL" | "ESTIMATE";
  quantity: number;
  unit: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  micronutrients: Record<string, number>;
  confidence: number;
  notes: string | null;
}

/**
 * One label read and one plate estimate, as the plan requires — the two cases
 * carry different confidence and drive different UI, so both need to be
 * reachable without an API key.
 */
const CANDIDATES: MockCandidate[] = [
  {
    foodName: "Greek yoghurt, plain",
    extractionType: "LABEL",
    quantity: 170,
    unit: "g",
    calories: 100,
    proteinG: 17,
    carbsG: 6,
    fatG: 0.7,
    micronutrients: { calcium_mg: 187, sodium_mg: 61, sugar_g: 4 },
    // High, because the values were printed rather than guessed.
    confidence: 0.96,
    notes: "Read from the printed nutrition panel for one 170 g container.",
  },
  {
    foodName: "Paneer butter masala with naan",
    extractionType: "ESTIMATE",
    quantity: 1,
    unit: "plate",
    calories: 720,
    proteinG: 24,
    carbsG: 68,
    fatG: 38,
    micronutrients: { calcium_mg: 420, iron_mg: 3.2, sodium_mg: 980, fiber_g: 5 },
    // Deliberately moderate. A plate estimate that claims 0.95 is lying, and
    // the UI is built to show this number honestly.
    confidence: 0.62,
    notes: "Portion assumed to be one restaurant serving with a single naan.",
  },
  {
    foodName: "Mixed green salad with grilled chicken",
    extractionType: "ESTIMATE",
    quantity: 1,
    unit: "bowl",
    calories: 340,
    proteinG: 31,
    carbsG: 14,
    fatG: 18,
    micronutrients: {
      vitamin_a_mcg: 310,
      vitamin_c_mg: 28,
      iron_mg: 2.1,
      fiber_g: 6,
      sodium_mg: 430,
    },
    confidence: 0.71,
    notes: "Dressing assumed to be about one tablespoon of vinaigrette.",
  },
];

export class MockVisionProvider implements NutritionVisionProvider {
  readonly name = "mock" as const;

  /** `mediaType` is unused: the mock does not look at the image, only its hash. */
  extractNutrition(image: Buffer, _mediaType?: string): Promise<NutritionExtraction> {
    const digest = createHash("sha256").update(image).digest();
    // The first byte is as good as any; the point is a stable mapping, not a
    // uniform one.
    const index = (digest[0] ?? 0) % CANDIDATES.length;
    const candidate = CANDIDATES[index];

    /* c8 ignore next 3 -- unreachable: index is a modulus of the array length */
    if (candidate === undefined) {
      throw new Error("Mock provider has no candidates configured.");
    }

    logger.debug(
      { provider: "mock", foodName: candidate.foodName },
      "Mock extraction selected by image hash",
    );

    // Parsed through the same schema as a real provider's output. If a
    // candidate above were edited into something the schema rejects, the mock
    // would fail exactly as Gemini would — the mock cannot drift into
    // producing data the real path could not.
    return Promise.resolve(nutritionExtractionSchema.parse(candidate));
  }
}
