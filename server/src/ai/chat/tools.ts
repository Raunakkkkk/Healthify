import { z } from "@healthify/shared";
import {
  MEAL_TYPES,
  MICRONUTRIENT_KEYS,
  foodEntryCreateSchema,
  goalUpdateSchema,
  isoDateSchema,
  type ChatToolName,
} from "@healthify/shared";

/**
 * What the assistant may do, described twice: once for the model and once for
 * the validator.
 *
 * The JSON schema below is what Gemini sees — it shapes the call the model
 * makes. The Zod schema is what actually decides whether the call is allowed,
 * and it is **derived from the same shared schemas the REST endpoints use**.
 * That is the point: a rule like "calories cannot exceed 5000" or "a food name
 * is required" is written once and enforced identically whether the request
 * arrives as JSON from the form or as a tool call from a model.
 *
 * A model's function call is untrusted input in exactly the way a request body
 * is. It is arguably less trustworthy, since it was generated rather than
 * typed.
 */

export interface ChatToolDefinition {
  name: ChatToolName;
  description: string;
  /** JSON Schema shown to the model. */
  parameters: Record<string, unknown>;
  /** The validator that decides whether the call runs. */
  input: z.ZodTypeAny;
}

const stringProp = (description: string) => ({ type: "string", description });
const numberProp = (description: string) => ({ type: "number", description });

/**
 * Entry creation for chat.
 *
 * Built from the REST create schema with `.omit()` rather than redeclared, so
 * the two cannot drift. `consumedAt` is optional here and defaults to now:
 * a user saying "log 2 eggs" means now, and forcing the model to invent a
 * timestamp invites it to hallucinate one.
 *
 * `imageId` is omitted entirely — chat has no image to attach, and leaving the
 * field reachable would let a model guess at ids.
 */
const createEntryInput = foodEntryCreateSchema.omit({ consumedAt: true, imageId: true }).extend({
  consumedAt: z
    .string()
    .refine((value) => !Number.isNaN(Date.parse(value)), "Must be a valid ISO-8601 date")
    .optional(),
});

const listEntriesInput = z.object({
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  mealType: z.enum(MEAL_TYPES).optional(),
  search: z.string().trim().min(1).max(200).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

const deleteEntryInput = z.object({
  id: z.string().uuid("Must be the id of an entry returned by list_food_entries"),
});

const weeklySummaryInput = z.object({
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
});

export const CHAT_TOOL_DEFINITIONS: ChatToolDefinition[] = [
  {
    name: "create_food_entry",
    description:
      "Log a food entry for the user. Use this when they say they ate or drank something. " +
      "Estimate calories and macros from your own nutrition knowledge if they do not give figures. " +
      "Always tell the user what you logged and the calorie figure you used.",
    parameters: {
      type: "object",
      properties: {
        foodName: stringProp("What was eaten, e.g. 'two boiled eggs'"),
        mealType: {
          type: "string",
          enum: [...MEAL_TYPES],
          description: "Which meal this belongs to",
        },
        quantity: numberProp("How much, as a number"),
        unit: stringProp("Unit for the quantity, e.g. g, ml, piece, plate"),
        calories: numberProp("Total calories for the whole portion"),
        proteinG: numberProp("Protein in grams"),
        carbsG: numberProp("Carbohydrates in grams"),
        fatG: numberProp("Fat in grams"),
        micronutrients: {
          type: "object",
          description:
            `Optional. Only these keys are allowed: ${MICRONUTRIENT_KEYS.join(", ")}. ` +
            "Omit any you do not know rather than guessing.",
        },
        consumedAt: stringProp("ISO-8601 timestamp. Omit for now, which is the usual case."),
      },
      required: ["foodName", "mealType", "quantity", "unit", "calories"],
    },
    input: createEntryInput,
  },
  {
    name: "list_food_entries",
    description:
      "Look up what the user has eaten. Use this before answering any question about their " +
      "intake, and before deleting anything, so you act on real data rather than memory.",
    parameters: {
      type: "object",
      properties: {
        from: stringProp("Start date, YYYY-MM-DD, inclusive"),
        to: stringProp("End date, YYYY-MM-DD, inclusive"),
        mealType: { type: "string", enum: [...MEAL_TYPES] },
        search: stringProp("Match against the food name"),
        limit: numberProp("How many to return, 1-50. Defaults to 20."),
      },
    },
    input: listEntriesInput,
  },
  {
    name: "delete_food_entry",
    description:
      "Delete one food entry by id. Call list_food_entries first to find the id — never guess " +
      "one. Confirm with the user which entry you are deleting before calling this.",
    parameters: {
      type: "object",
      properties: { id: stringProp("The entry id from list_food_entries") },
      required: ["id"],
    },
    input: deleteEntryInput,
  },
  {
    name: "get_active_goal",
    description:
      "Get the calorie and macro targets in force on a date. Use this before commenting on " +
      "whether the user is over or under target.",
    parameters: {
      type: "object",
      properties: { date: stringProp("YYYY-MM-DD. Omit for today.") },
    },
    input: z.object({ date: isoDateSchema.optional() }),
  },
  {
    name: "update_goal",
    description:
      "Change the user's current targets. Only use this when they explicitly ask to change a " +
      "goal. Never adjust a goal to make their intake look better.",
    parameters: {
      type: "object",
      properties: {
        dailyCalories: numberProp("New daily calorie target"),
        proteinG: numberProp("New daily protein target in grams"),
        carbsG: numberProp("New daily carbohydrate target in grams"),
        fatG: numberProp("New daily fat target in grams"),
      },
    },
    // The REST update schema, unchanged — including its "at least one field"
    // rule, so an empty update is refused here exactly as it is over HTTP.
    input: goalUpdateSchema,
  },
  {
    name: "get_weekly_summary",
    description:
      "Totals and daily averages against the user's goal for a date range, defaulting to the " +
      "last seven days. Use this for 'how did I do this week' questions rather than listing " +
      "every entry.",
    parameters: {
      type: "object",
      properties: {
        from: stringProp("Start date, YYYY-MM-DD. Defaults to six days ago."),
        to: stringProp("End date, YYYY-MM-DD. Defaults to today."),
      },
    },
    input: weeklySummaryInput,
  },
];

export const CHAT_TOOL_BY_NAME = new Map<string, ChatToolDefinition>(
  CHAT_TOOL_DEFINITIONS.map((tool) => [tool.name, tool]),
);
