import { describe, expect, it } from "vitest";
import {
  MICRONUTRIENT_KEYS,
  MICRONUTRIENTS,
  isMicronutrientKey,
  micronutrientsSchema,
} from "./micronutrients.js";

describe("catalog", () => {
  it("gives every nutrient a label and a unit", () => {
    for (const key of MICRONUTRIENT_KEYS) {
      expect(MICRONUTRIENTS[key].label.length).toBeGreaterThan(0);
      expect(MICRONUTRIENTS[key].unit.length).toBeGreaterThan(0);
    }
  });

  it("encodes the unit in every key name", () => {
    // `sodium_mg` cannot be misread; a bare `sodium` invites milligrams and
    // grams into the same column.
    for (const key of MICRONUTRIENT_KEYS) {
      expect(key).toMatch(/_(mg|mcg|g)$/);
    }
  });

  it("does not treat inherited Object properties as keys", () => {
    // A plain `key in MICRONUTRIENTS` check would accept these.
    expect(isMicronutrientKey("toString")).toBe(false);
    expect(isMicronutrientKey("constructor")).toBe(false);
    expect(isMicronutrientKey("__proto__")).toBe(false);
  });
});

describe("micronutrientsSchema", () => {
  it("accepts a partial set of known keys", () => {
    const result = micronutrientsSchema.safeParse({ sodium_mg: 420, iron_mg: 2.5 });

    expect(result.success).toBe(true);
    expect(result.success && result.data).toEqual({ sodium_mg: 420, iron_mg: 2.5 });
  });

  it("accepts an empty object and defaults undefined to empty", () => {
    expect(micronutrientsSchema.safeParse({}).success).toBe(true);
    expect(micronutrientsSchema.parse(undefined)).toEqual({});
  });

  it("rejects an unknown key rather than dropping it silently", () => {
    // A typo must surface as an error the user can act on, not a value that
    // disappears without explanation.
    const result = micronutrientsSchema.safeParse({ sodum_mg: 100 });

    expect(result.success).toBe(false);
    expect(result.success === false && result.error.issues[0]?.message).toContain("sodum_mg");
  });

  it("names every unknown key when there are several", () => {
    const result = micronutrientsSchema.safeParse({ foo: 1, bar: 2 });
    const message = result.success === false ? (result.error.issues[0]?.message ?? "") : "";

    expect(message).toContain("foo");
    expect(message).toContain("bar");
  });

  it("lists the allowed keys in the error, so the fix is obvious", () => {
    const result = micronutrientsSchema.safeParse({ nope: 1 });
    const message = result.success === false ? (result.error.issues[0]?.message ?? "") : "";

    expect(message).toContain("sodium_mg");
  });

  it("rejects a negative value", () => {
    expect(micronutrientsSchema.safeParse({ sodium_mg: -1 }).success).toBe(false);
  });

  it("accepts zero, which is a meaningful measurement", () => {
    expect(micronutrientsSchema.safeParse({ sodium_mg: 0 }).success).toBe(true);
  });

  it("rejects a non-numeric value", () => {
    expect(micronutrientsSchema.safeParse({ sodium_mg: "420" }).success).toBe(false);
  });

  it("rejects NaN and Infinity, which survive a plain number check", () => {
    expect(micronutrientsSchema.safeParse({ sodium_mg: Number.NaN }).success).toBe(false);
    expect(micronutrientsSchema.safeParse({ sodium_mg: Number.POSITIVE_INFINITY }).success).toBe(
      false,
    );
  });
});
