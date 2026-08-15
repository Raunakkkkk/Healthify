import { describe, expect, it } from "vitest";
import { parseExtractionResponse } from "../../src/ai/parseExtraction.js";
import { AppError } from "../../src/errors/AppError.js";

/**
 * What a language model is allowed to talk this application into believing.
 *
 * Every case below is JSON that parses cleanly and would satisfy a "did the
 * model reply?" check. The point of this layer is that parsing is not the same
 * as being usable: a negative calorie count, a confidence of 3, or a `sodium`
 * key that should be `sodium_mg` are all well-formed and all wrong.
 */

const VALID = {
  food_name: "Grilled chicken salad",
  extraction_type: "ESTIMATE",
  quantity: 1,
  unit: "bowl",
  calories: 340,
  protein_g: 31,
  carbs_g: 14,
  fat_g: 18,
  micronutrients: { iron_mg: 2.1, sodium_mg: 430 },
  confidence: 0.71,
  notes: "Dressing assumed to be one tablespoon.",
};

const json = (overrides: Record<string, unknown>) => JSON.stringify({ ...VALID, ...overrides });

/** Asserts the failure is the deliberate one, not an incidental crash. */
function expectRejected(body: string): AppError {
  try {
    parseExtractionResponse(body);
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe("AI_EXTRACTION_FAILED");
    return error as AppError;
  }
  throw new Error("Expected the extraction to be rejected, but it was accepted.");
}

describe("accepting a well-formed extraction", () => {
  it("maps snake_case model output onto the application's camelCase", () => {
    const result = parseExtractionResponse(json({}));

    expect(result).toMatchObject({
      foodName: "Grilled chicken salad",
      extractionType: "ESTIMATE",
      proteinG: 31,
      carbsG: 14,
      fatG: 18,
      confidence: 0.71,
    });
  });

  it("keeps canonical micronutrient keys", () => {
    const result = parseExtractionResponse(json({}));
    expect(result.micronutrients).toEqual({ iron_mg: 2.1, sodium_mg: 430 });
  });

  it("treats absent micronutrients as an empty set, not a failure", () => {
    const result = parseExtractionResponse(json({ micronutrients: undefined }));
    expect(result.micronutrients).toEqual({});
  });

  it("defaults macros to zero when the model omits them", () => {
    const body = JSON.stringify({
      food_name: "Black coffee",
      extraction_type: "ESTIMATE",
      quantity: 1,
      unit: "cup",
      calories: 2,
      confidence: 0.9,
    });

    expect(parseExtractionResponse(body)).toMatchObject({ proteinG: 0, carbsG: 0, fatG: 0 });
  });

  it("accepts a null note", () => {
    expect(parseExtractionResponse(json({ notes: null })).notes).toBeNull();
  });

  it("accepts both extraction types", () => {
    expect(parseExtractionResponse(json({ extraction_type: "LABEL" })).extractionType).toBe(
      "LABEL",
    );
    expect(parseExtractionResponse(json({ extraction_type: "ESTIMATE" })).extractionType).toBe(
      "ESTIMATE",
    );
  });
});

describe("rejecting output that parses but is unusable", () => {
  it("rejects negative calories", () => {
    expectRejected(json({ calories: -40 }));
  });

  it("rejects calories beyond the per-entry ceiling", () => {
    // 5000 is the database check constraint; a value past it would be accepted
    // here only to fail on insert, long after the user was shown it.
    expectRejected(json({ calories: 99_000 }));
  });

  it("rejects a confidence outside 0..1", () => {
    expectRejected(json({ confidence: 3 }));
    expectRejected(json({ confidence: -0.5 }));
  });

  it("rejects a micronutrient key that is not in the catalog", () => {
    // The classic model error: dropping the unit suffix. Silently discarding it
    // would lose data the user was shown; accepting it would split the sodium
    // row in every report.
    expectRejected(json({ micronutrients: { sodium: 430 } }));
  });

  it("rejects a negative micronutrient value", () => {
    expectRejected(json({ micronutrients: { iron_mg: -1 } }));
  });

  it("rejects an unknown extraction type", () => {
    expectRejected(json({ extraction_type: "GUESS" }));
  });

  it("rejects a zero or negative quantity", () => {
    expectRejected(json({ quantity: 0 }));
    expectRejected(json({ quantity: -2 }));
  });

  it("rejects an empty food name", () => {
    expectRejected(json({ food_name: "   " }));
  });

  it("rejects a string where a number belongs", () => {
    // Constrained decoding makes this rare, not impossible.
    expectRejected(json({ calories: "about 340" }));
  });

  it("rejects NaN and Infinity", () => {
    // JSON has no literal for either, so they arrive as strings or nulls.
    expectRejected(json({ calories: null }));
    expectRejected(json({ calories: "Infinity" }));
  });

  it("drops an unknown top-level field instead of letting it through", () => {
    // Fields are mapped by an explicit allow-list, so a key the model
    // volunteers cannot influence the result. It is logged — an extra key is
    // the first sign of prompt drift — but it does not fail a user's upload.
    const result = parseExtractionResponse(json({ sodium_percent_dv: 18 }));

    expect(result).not.toHaveProperty("sodium_percent_dv");
    expect(result.calories).toBe(340);
  });
});

describe("rejecting malformed replies", () => {
  it("rejects text that is not JSON", () => {
    expectRejected("I'm sorry, I can't help with that.");
  });

  it("rejects JSON that is not an object", () => {
    expectRejected("[]");
    expectRejected('"a string"');
    expectRejected("42");
  });

  it("rejects an empty object", () => {
    expectRejected("{}");
  });
});

describe("the no-food sentinel", () => {
  it("is reported as its own actionable message", () => {
    const error = expectRejected(json({ food_name: "NO_FOOD_DETECTED", calories: 0 }));

    // Distinct from the generic failure, because the user can act on it: this
    // photo has no food in it, so a better photo will help.
    expect(error.message).toMatch(/no food or nutrition label/i);
  });
});

describe("what the client is told", () => {
  it("never leaks the model's raw output into the error message", () => {
    // The reply can contain arbitrary model text. Surfacing it would put
    // unreviewed content in the UI and could expose request internals.
    const error = expectRejected(json({ calories: -1, food_name: "SECRET-INTERNAL-VALUE-12345" }));

    expect(error.message).not.toContain("SECRET-INTERNAL-VALUE-12345");
    expect(error.message).not.toContain("-1");
  });

  it("gives a message that tells the user what to do next", () => {
    const error = expectRejected(json({ calories: -1 }));
    expect(error.message).toMatch(/manually|try again/i);
  });
});
