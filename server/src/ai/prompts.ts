import { MICRONUTRIENT_KEYS, MAX_CALORIES_PER_ENTRY } from "@healthify/shared";

/**
 * The extraction prompt.
 *
 * Written to make the model's *uncertainty* legible rather than to squeeze out
 * a confident-sounding answer. A nutrition tracker that silently reports a
 * guess as a reading is worse than one that says it is guessing, because the
 * user cannot tell the two apart after the fact.
 *
 * Three instructions carry most of the weight:
 *
 * - **Distinguish reading from estimating.** A printed label is transcription;
 *   a photo of a plate is inference. They get different `extraction_type`
 *   values and different confidence bands, and the UI presents them
 *   differently on that basis.
 * - **Omit rather than invent.** The natural failure mode of an LLM asked for
 *   twelve micronutrients is to produce twelve plausible numbers. An absent key
 *   means "unknown", which the app can represent honestly; a fabricated one is
 *   indistinguishable from a measurement.
 * - **Use only the canonical keys**, interpolated from the catalog below, so
 *   the prompt cannot drift out of step with the validator. Adding a nutrient
 *   to `MICRONUTRIENTS` updates this text automatically.
 */
export function buildExtractionPrompt(): string {
  return `You are a nutrition data extractor. You are given ONE image and must return structured nutrition data for it.

FIRST, decide which kind of image this is:

- A **nutrition label** — a printed nutrition facts panel, ingredient list, or packaging with numeric values on it.
  Set extraction_type to "LABEL".
  TRANSCRIBE the printed values exactly. Do not adjust, round differently, or "improve" them.
  If the panel states a serving size, report that serving as quantity and unit.
  Confidence should be high (0.85–1.0) when the text is legible, and lower when it is blurred or partly hidden.

- **Food** — a plate, bowl, glass, lunchbox or any prepared or raw food without a printed panel.
  Set extraction_type to "ESTIMATE".
  Estimate the values from what is visible. Judge the portion against ordinary references in the frame
  (a dinner plate is about 27 cm, a fork about 19 cm, a standard mug holds about 240 ml).
  Confidence should be honest and is usually 0.4–0.8. Do NOT report high confidence for an estimate.
  If the dish is ambiguous, or the portion is hard to judge, or the image is dark or blurred, go lower still.

RULES THAT APPLY TO BOTH:

1. Report values for the WHOLE portion shown, not per 100 g — unless the image is a label, in which case
   report one serving as the label defines it. State the assumption in "notes".

2. calories must be between 0 and ${MAX_CALORIES_PER_ENTRY} for the portion described. If what you see would
   exceed that, describe a single serving of it instead and say so in "notes".

3. Macronutrients are in grams.

4. micronutrients may ONLY use these exact keys:
${MICRONUTRIENT_KEYS.map((key) => `   - ${key}`).join("\n")}

   The unit is part of the key: sodium_mg is milligrams, fiber_g is grams, vitamin_a_mcg is micrograms.

   OMIT any nutrient you do not actually know. An omitted key means "unknown" and is handled correctly by
   the application. A guessed number is indistinguishable from a measured one and is worse than nothing.
   For a label, include only what is printed. For food, include only nutrients the dish is genuinely
   notable for.

5. "notes" is one short sentence naming the assumption a reviewer most needs to check — the portion size,
   the preparation method, or what was unreadable. Use null if there is genuinely nothing to flag.

6. confidence is your own honest probability, from 0 to 1, that these values are close to correct.
   It is shown to the user. Do not inflate it.

IF THE IMAGE CONTAINS NO FOOD AND NO NUTRITION LABEL — a person, a landscape, a screenshot, a blank wall —
set food_name to "NO_FOOD_DETECTED", calories to 0, and confidence to 0. Do not guess at a meal that is
not there.

Return only the structured object.`;
}
