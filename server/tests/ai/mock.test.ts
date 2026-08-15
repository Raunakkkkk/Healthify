import { describe, expect, it } from "vitest";
import { nutritionExtractionSchema } from "@healthify/shared";
import { MockVisionProvider } from "../../src/ai/mock.js";

/**
 * The mock is a real provider, not a test double, so it is held to the same
 * contract as Gemini: it returns data that satisfies the shared schema, or it
 * fails. These tests exist because a mock that drifts into producing something
 * the real path could not accept makes every test that depends on it worthless.
 */
const provider = new MockVisionProvider();

describe("determinism", () => {
  it("returns the same result for the same bytes", async () => {
    const image = Buffer.from("a photo of lunch");

    const first = await provider.extractNutrition(image, "image/jpeg");
    const second = await provider.extractNutrition(image, "image/jpeg");

    expect(first).toEqual(second);
  });

  it("keys off content, so different images can give different answers", async () => {
    // Not a guarantee that any two differ — that is a hash property, not a
    // contract — but across a spread of inputs more than one candidate must be
    // reachable, or the "label vs estimate" paths could never both be demoed.
    const results = await Promise.all(
      Array.from({ length: 40 }, (_unused, index) =>
        provider.extractNutrition(Buffer.from(`image-${index}`), "image/jpeg"),
      ),
    );

    const distinct = new Set(results.map((result) => result.foodName));
    expect(distinct.size).toBeGreaterThan(1);
  });

  it("survives an empty buffer without throwing", async () => {
    // Real uploads cannot be empty — validation rejects them first — but the
    // provider must not be the thing that explodes if one arrives.
    await expect(provider.extractNutrition(Buffer.alloc(0), "image/jpeg")).resolves.toBeDefined();
  });
});

describe("contract compliance", () => {
  it("produces output the shared schema accepts, for every candidate", async () => {
    for (let index = 0; index < 40; index += 1) {
      const result = await provider.extractNutrition(Buffer.from(`sample-${index}`), "image/jpeg");
      expect(nutritionExtractionSchema.safeParse(result).success).toBe(true);
    }
  });

  it("uses only canonical micronutrient keys", async () => {
    // A mock with a `sodium` key would pass its own tests and fail the moment
    // the value reached the entry form.
    for (let index = 0; index < 40; index += 1) {
      const result = await provider.extractNutrition(Buffer.from(`sample-${index}`), "image/jpeg");
      const reparsed = nutritionExtractionSchema.safeParse({ ...result });
      expect(reparsed.success, JSON.stringify(result.micronutrients)).toBe(true);
    }
  });

  it("identifies itself as the mock", () => {
    // Surfaced to the client, which badges the values as sample data. Silently
    // presenting these as a real reading would be the worst outcome here.
    expect(provider.name).toBe("mock");
  });
});

describe("honesty about confidence", () => {
  it("reports high confidence only for label reads", async () => {
    const results = await Promise.all(
      Array.from({ length: 60 }, (_unused, index) =>
        provider.extractNutrition(Buffer.from(`conf-${index}`), "image/jpeg"),
      ),
    );

    for (const result of results) {
      if (result.extractionType === "ESTIMATE") {
        // A plate estimate claiming near-certainty would teach the UI to
        // display a number that means nothing.
        expect(result.confidence).toBeLessThan(0.85);
      } else {
        expect(result.confidence).toBeGreaterThanOrEqual(0.85);
      }
      expect(result.confidence).toBeGreaterThan(0);
      expect(result.confidence).toBeLessThanOrEqual(1);
    }
  });

  it("offers both a label read and a plate estimate", async () => {
    const types = new Set(
      await Promise.all(
        Array.from({ length: 60 }, async (_unused, index) => {
          const result = await provider.extractNutrition(
            Buffer.from(`type-${index}`),
            "image/jpeg",
          );
          return result.extractionType;
        }),
      ),
    );

    expect(types).toContain("LABEL");
    expect(types).toContain("ESTIMATE");
  });
});
