import { isChatToolName, MEAL_TYPE_LABELS, type ChatToolName } from "@healthify/shared";
import { AppError } from "../../errors/AppError.js";
import { logger } from "../../config/logger.js";
import { todayIn } from "../../lib/requestTime.js";
import { addDays } from "../../lib/timezone.js";
import * as entryService from "../../services/foodEntryService.js";
import * as goalService from "../../services/goalService.js";
import * as reportService from "../../services/reportService.js";
import type { UserId } from "../../repositories/types.js";
import { CHAT_TOOL_BY_NAME } from "./tools.js";

/**
 * Executing a model's tool call.
 *
 * Three properties this module exists to guarantee:
 *
 * 1. **Every tool is a thin adapter over a service.** No tool contains a
 *    business rule. `create_food_entry` calls the same `createEntry` the REST
 *    controller calls, so a meal logged by chat passes through identical
 *    validation, identical constraints, and identical provenance handling. If a
 *    rule ever appears here, it is a bug — it means chat and HTTP can now
 *    disagree about what is allowed.
 *
 * 2. **`userId` is supplied by the caller, never by the model.** It is not a
 *    tool parameter and no schema accepts it, so no amount of prompting can
 *    make the assistant read or write another user's data. The branded `UserId`
 *    type means an unscoped service call would not compile.
 *
 * 3. **Invalid input comes back as a correctable error**, not an exception. A
 *    model that omits `calories` should be told so and given the chance to try
 *    again; throwing would end the turn with a failure the user cannot act on.
 *    Only the *model* sees these messages, so they are written for a model.
 *
 * There is no SDK import anywhere in this file. The dispatcher takes a name and
 * a bag of arguments, so the whole tool surface is testable without a network
 * call or an API key.
 */

export interface ToolResult {
  /** False for both refusals and failures — the model reacts the same way to each. */
  ok: boolean;
  /** Fed back to the model as the function response. */
  data: unknown;
  /** One line for the UI's action card, and for the persisted transcript. */
  summary: string;
}

export interface DispatchContext {
  userId: UserId;
  /** Resolves "today" and "this week" on the user's calendar, not UTC's. */
  timeZone: string;
}

const DEFAULT_LIST_LIMIT = 20;
const WEEK_LENGTH_DAYS = 7;

export async function executeTool(
  context: DispatchContext,
  name: string,
  rawArguments: unknown,
): Promise<ToolResult> {
  if (!isChatToolName(name)) {
    // A hallucinated tool name is a normal event, not a crash. Naming the real
    // tools gives the model what it needs to correct itself.
    return refuse(
      `There is no tool called "${name}". Available tools: ${[...CHAT_TOOL_BY_NAME.keys()].join(", ")}.`,
    );
  }

  const definition = CHAT_TOOL_BY_NAME.get(name);
  /* c8 ignore next -- unreachable: isChatToolName and the map share one source */
  if (definition === undefined) return refuse(`Tool "${name}" is not available.`);

  const parsed = definition.input.safeParse(rawArguments ?? {});
  if (!parsed.success) {
    // The same shared schema the REST endpoint uses produced this. The model
    // gets the field paths so it can fix the specific argument.
    const problems = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ");
    return refuse(`Invalid arguments for ${name}. ${problems}`);
  }

  try {
    return await run(context, name, parsed.data);
  } catch (error) {
    // A deliberate application error is information the model can use — "that
    // goal overlaps an existing one" is something it can explain or work
    // around. Anything else is a genuine bug and must not have its internals
    // shown to a model that will repeat them to the user.
    if (error instanceof AppError) {
      logger.debug({ tool: name, code: error.code }, "Chat tool refused by a service rule");
      return refuse(error.message);
    }

    logger.error({ err: error, tool: name }, "Chat tool failed unexpectedly");
    return {
      ok: false,
      data: { error: "That action could not be completed." },
      summary: `${name} failed`,
    };
  }
}

function refuse(message: string): ToolResult {
  return { ok: false, data: { error: message }, summary: message };
}

async function run(
  context: DispatchContext,
  name: ChatToolName,
  input: unknown,
): Promise<ToolResult> {
  const { userId, timeZone } = context;

  switch (name) {
    case "create_food_entry":
      return createFoodEntry(context, input as CreateEntryArgs);

    case "list_food_entries": {
      const args = input as ListEntriesArgs;
      const page = await entryService.listEntries(userId, {
        page: 1,
        pageSize: args.limit ?? DEFAULT_LIST_LIMIT,
        sort: "-consumedAt",
        ...(args.from === undefined ? {} : { from: new Date(`${args.from}T00:00:00`) }),
        ...(args.to === undefined ? {} : { to: new Date(`${args.to}T23:59:59.999`) }),
        ...(args.mealType === undefined ? {} : { mealType: args.mealType }),
        ...(args.search === undefined ? {} : { search: args.search }),
      });

      return {
        ok: true,
        // Trimmed deliberately: the model needs enough to answer and to pick an
        // id, not every column. Smaller context, less to misread.
        data: {
          total: page.total,
          entries: page.items.map((entry) => ({
            id: entry.id,
            foodName: entry.foodName,
            mealType: entry.mealType,
            quantity: entry.quantity,
            unit: entry.unit,
            calories: entry.calories,
            proteinG: entry.proteinG,
            carbsG: entry.carbsG,
            fatG: entry.fatG,
            consumedAt: entry.consumedAt,
          })),
        },
        summary:
          page.total === 0
            ? "Found no matching entries"
            : `Found ${page.total} ${page.total === 1 ? "entry" : "entries"}`,
      };
    }

    case "delete_food_entry": {
      const args = input as { id: string };
      // Throws EntryNotFoundError for an id belonging to somebody else, exactly
      // as the REST route does — so a guessed id cannot confirm what exists.
      const entry = await entryService.getEntry(userId, args.id);
      await entryService.deleteEntry(userId, args.id);

      return {
        ok: true,
        data: { deleted: true, foodName: entry.foodName },
        summary: `Deleted ${entry.foodName}`,
      };
    }

    case "get_active_goal": {
      const args = input as { date?: string };
      const date = args.date ?? todayIn(timeZone);
      const goal = await goalService.findActiveGoal(userId, date);

      if (goal === null) {
        return {
          ok: true,
          data: { hasGoal: false, date },
          summary: "No goal is set for that date",
        };
      }

      return {
        ok: true,
        data: { hasGoal: true, date, goal },
        summary: `Target ${goal.dailyCalories} kcal/day`,
      };
    }

    case "update_goal": {
      const today = todayIn(timeZone);
      const current = await goalService.findActiveGoal(userId, today);

      if (current === null) {
        return refuse(
          "There is no active goal to update. Ask the user to set one on the Goals screen first.",
        );
      }

      const updated = await goalService.updateGoal(userId, current.id, input as GoalUpdateArgs);
      return {
        ok: true,
        data: { goal: updated },
        summary: `Goal updated to ${updated.dailyCalories} kcal/day`,
      };
    }

    case "get_weekly_summary": {
      const args = input as { from?: string; to?: string };
      const to = args.to ?? todayIn(timeZone);
      const from = args.from ?? addDays(to, -(WEEK_LENGTH_DAYS - 1));

      const comparison = await reportService.getGoalComparison(userId, from, to, timeZone);

      return {
        ok: true,
        data: {
          from,
          to,
          timeZone,
          dailyAverages: comparison.averages,
          targets: comparison.targets,
          progress: comparison.progress,
          days: comparison.daily.map((day) => ({
            date: day.date,
            calories: day.actual.calories,
            target: day.target?.calories ?? null,
          })),
        },
        summary: `Summarised ${from} to ${to}`,
      };
    }
  }
}

// --- argument shapes, after validation ----------------------------------------

interface CreateEntryArgs {
  foodName: string;
  mealType: "BREAKFAST" | "LUNCH" | "DINNER" | "SNACK";
  quantity: number;
  unit: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  micronutrients: Record<string, number>;
  consumedAt?: string;
}

interface ListEntriesArgs {
  from?: string;
  to?: string;
  mealType?: "BREAKFAST" | "LUNCH" | "DINNER" | "SNACK";
  search?: string;
  limit?: number;
}

type GoalUpdateArgs = Parameters<typeof goalService.updateGoal>[2];

async function createFoodEntry(
  context: DispatchContext,
  args: CreateEntryArgs,
): Promise<ToolResult> {
  const entry = await entryService.createEntry(
    context.userId,
    {
      foodName: args.foodName,
      mealType: args.mealType,
      quantity: args.quantity,
      unit: args.unit,
      calories: args.calories,
      proteinG: args.proteinG,
      carbsG: args.carbsG,
      fatG: args.fatG,
      micronutrients: args.micronutrients,
      // "Log 2 eggs" means now. Making the model produce a timestamp invites it
      // to invent one, and an invented time lands the meal on the wrong day.
      consumedAt: args.consumedAt === undefined ? new Date() : new Date(args.consumedAt),
    },
    // Provenance is set here, by the calling code path — never by the model.
    { source: "CHAT" },
  );

  return {
    ok: true,
    data: { id: entry.id, foodName: entry.foodName, calories: entry.calories },
    summary: `Logged ${entry.foodName} — ${Math.round(entry.calories)} kcal (${MEAL_TYPE_LABELS[entry.mealType]})`,
  };
}
