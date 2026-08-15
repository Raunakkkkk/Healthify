import { z } from "zod";

/**
 * The canonical micronutrient vocabulary.
 *
 * Micronutrients are stored as JSONB, which keeps the schema flexible — but
 * free-form keys make the micronutrient report meaningless: `sodium_mg`,
 * `sodium` and `Sodium` become three rows that never sum, and a user who logged
 * sodium every day sees it split three ways.
 *
 * So the storage stays flexible and the *keys* are constrained. This catalog is
 * the single definition, used by the entry form, the AI extraction prompt, the
 * validator, and the report aggregation. Adding a nutrient is a one-line change
 * here and everything downstream picks it up.
 *
 * Units are baked into the key name deliberately. `sodium_mg` cannot be
 * misread; a bare `sodium` invites milligrams and grams into the same column.
 */
export const MICRONUTRIENTS = {
  vitamin_a_mcg: { label: "Vitamin A", unit: "mcg" },
  vitamin_c_mg: { label: "Vitamin C", unit: "mg" },
  vitamin_d_mcg: { label: "Vitamin D", unit: "mcg" },
  calcium_mg: { label: "Calcium", unit: "mg" },
  iron_mg: { label: "Iron", unit: "mg" },
  potassium_mg: { label: "Potassium", unit: "mg" },
  sodium_mg: { label: "Sodium", unit: "mg" },
  magnesium_mg: { label: "Magnesium", unit: "mg" },
  zinc_mg: { label: "Zinc", unit: "mg" },
  fiber_g: { label: "Fibre", unit: "g" },
  sugar_g: { label: "Sugar", unit: "g" },
  cholesterol_mg: { label: "Cholesterol", unit: "mg" },
} as const satisfies Record<string, { label: string; unit: string }>;

export type MicronutrientKey = keyof typeof MICRONUTRIENTS;

export const MICRONUTRIENT_KEYS = Object.keys(MICRONUTRIENTS) as MicronutrientKey[];

/** A logged set of micronutrients. Every key optional; absent means "not known". */
export type Micronutrients = Partial<Record<MicronutrientKey, number>>;

export function isMicronutrientKey(value: string): value is MicronutrientKey {
  return Object.prototype.hasOwnProperty.call(MICRONUTRIENTS, value);
}

export function micronutrientLabel(key: MicronutrientKey): string {
  return MICRONUTRIENTS[key].label;
}

export function micronutrientUnit(key: MicronutrientKey): string {
  return MICRONUTRIENTS[key].unit;
}

/**
 * An upper bound per nutrient would be arbitrary and wrong for edge cases
 * (fortified foods, large portions), so only the invariants that are always
 * true are enforced: known key, finite, non-negative.
 */
const microValueSchema = z
  .number({ invalid_type_error: "Must be a number" })
  .finite("Must be a finite number")
  .nonnegative("Must be zero or greater");

/**
 * Validates the JSONB payload. Unknown keys are rejected rather than silently
 * dropped — a typo like `sodum_mg` should be a 422 the user can act on, not a
 * value that vanishes without explanation.
 */
export const micronutrientsSchema = z
  .record(z.string(), microValueSchema)
  .refine(
    (value) => Object.keys(value).every(isMicronutrientKey),
    (value) => {
      const unknown = Object.keys(value).filter((key) => !isMicronutrientKey(key));
      return {
        message:
          `Unknown micronutrient key${unknown.length === 1 ? "" : "s"}: ${unknown.join(", ")}. ` +
          `Allowed keys: ${MICRONUTRIENT_KEYS.join(", ")}.`,
      };
    },
  )
  .transform((value) => value as Micronutrients)
  .default({});
