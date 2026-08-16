import type { ChatToolCall } from "@healthify/shared";
import { todayIn } from "../../lib/requestTime.js";
import { addDays } from "../../lib/timezone.js";
import type {
  ChatProvider,
  ChatTurnCallbacks,
  ChatTurnInput,
  ChatTurnResult,
  ToolExecutor,
} from "./types.js";

/**
 * An offline assistant, and the default one.
 *
 * This is not a canned-response stub. It reads the message with plain keyword
 * rules, calls the **real tools through the real dispatcher**, and answers from
 * what they actually return — so logging a meal in chat genuinely writes an
 * entry, and asking about the week genuinely reads it back.
 *
 * That distinction is the whole point. The tool layer, the validation, the
 * ownership scoping, the persistence and the UI are exercised identically to
 * the Gemini path; only the thing choosing which tool to call differs. A stub
 * that returned fixed prose would leave every one of those untested and would
 * make the demo a lie.
 *
 * What it obviously cannot do is understand language. It handles the handful of
 * phrasings the assignment demonstrates and says plainly when it does not
 * follow — it never pretends to have understood.
 */

interface Intent {
  run: (
    input: ChatTurnInput,
    execute: ToolExecutor,
    callbacks: ChatTurnCallbacks,
    calls: ChatToolCall[],
  ) => Promise<string>;
}

const NOTE =
  "\n\n_(Offline sample assistant — set `AI_PROVIDER=gemini` with an API key for real conversation.)_";

export class MockChatProvider implements ChatProvider {
  readonly name = "mock" as const;

  async respond(
    input: ChatTurnInput,
    execute: ToolExecutor,
    callbacks: ChatTurnCallbacks,
  ): Promise<ChatTurnResult> {
    const calls: ChatToolCall[] = [];

    // The same stages Gemini reports, for the same reason the mock exists at
    // all: a UI built against the offline provider must behave identically
    // when the real one is switched on.
    callbacks.onStatus("understanding");
    const intent = classify(input.message);

    const content = (await intent.run(input, execute, callbacks, calls)) + NOTE;
    callbacks.onStatus("composing");
    callbacks.onToken(content);

    return { content, toolCalls: calls };
  }
}

/** Runs a tool and records it, so the mock and Gemini produce identical transcripts. */
async function call(
  execute: ToolExecutor,
  callbacks: ChatTurnCallbacks,
  calls: ChatToolCall[],
  name: string,
  args: Record<string, unknown>,
): Promise<{ ok: boolean; data: unknown; summary: string }> {
  callbacks.onStatus("acting");
  callbacks.onToolCall(name, args);
  const result = await execute(name, args);
  callbacks.onToolResult(name, result.ok, result.summary);
  calls.push({ name, arguments: args, summary: result.summary, ok: result.ok });
  return result;
}

function classify(message: string): Intent {
  const text = message.toLowerCase();

  if (/\b(log|ate|eaten|had|drank|add)\b/.test(text) && !/\bwhat\b/.test(text)) {
    return { run: logMeal };
  }
  if (/\b(week|weekly|summary|how (did|am) i)\b/.test(text)) return { run: weeklySummary };
  if (/\b(goal|target)\b/.test(text)) return { run: activeGoal };
  if (/\b(what|show|list|today|eaten|intake|calories)\b/.test(text)) return { run: listToday };

  return { run: help };
}

/**
 * A deliberately small food table.
 *
 * Enough to demonstrate the flow end to end without pretending to be a
 * nutrition database — the real one is the model's own knowledge, which is
 * what Gemini brings.
 */
const FOODS: Array<{
  match: RegExp;
  name: string;
  unit: string;
  kcal: number;
  p: number;
  c: number;
  f: number;
}> = [
  { match: /\begg/, name: "Boiled egg", unit: "piece", kcal: 78, p: 6.3, c: 0.6, f: 5.3 },
  { match: /\b(roti|chapati)/, name: "Roti", unit: "piece", kcal: 104, p: 3.1, c: 20, f: 1.6 },
  { match: /\brice\b/, name: "Cooked rice", unit: "bowl", kcal: 205, p: 4.3, c: 45, f: 0.4 },
  { match: /\bdal|lentil/, name: "Dal", unit: "bowl", kcal: 180, p: 12, c: 27, f: 2.5 },
  { match: /\b(banana)/, name: "Banana", unit: "piece", kcal: 105, p: 1.3, c: 27, f: 0.4 },
  { match: /\b(apple)/, name: "Apple", unit: "piece", kcal: 95, p: 0.5, c: 25, f: 0.3 },
  {
    match: /\b(milk|chai|tea)/,
    name: "Tea with milk",
    unit: "cup",
    kcal: 105,
    p: 3.4,
    c: 12,
    f: 4.5,
  },
  { match: /\b(coffee)/, name: "Coffee", unit: "cup", kcal: 5, p: 0.3, c: 0, f: 0 },
  { match: /\b(chicken)/, name: "Grilled chicken", unit: "g", kcal: 165, p: 31, c: 0, f: 3.6 },
  { match: /\b(salad)/, name: "Mixed salad", unit: "bowl", kcal: 120, p: 3, c: 12, f: 7 },
];

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

function parseQuantity(text: string): number {
  const digits = /\b(\d+(?:\.\d+)?)\b/.exec(text);
  if (digits?.[1] !== undefined) return Number(digits[1]);

  for (const [word, value] of Object.entries(WORD_NUMBERS)) {
    if (new RegExp(`\\b${word}\\b`).test(text)) return value;
  }
  return 1;
}

function guessMealType(text: string, hour: number): "BREAKFAST" | "LUNCH" | "DINNER" | "SNACK" {
  if (/\bbreakfast\b/.test(text)) return "BREAKFAST";
  if (/\blunch\b/.test(text)) return "LUNCH";
  if (/\bdinner\b/.test(text)) return "DINNER";
  if (/\bsnack\b/.test(text)) return "SNACK";

  if (hour < 11) return "BREAKFAST";
  if (hour < 16) return "LUNCH";
  if (hour < 21) return "DINNER";
  return "SNACK";
}

async function logMeal(
  input: ChatTurnInput,
  execute: ToolExecutor,
  callbacks: ChatTurnCallbacks,
  calls: ChatToolCall[],
): Promise<string> {
  const text = input.message.toLowerCase();
  const food = FOODS.find((candidate) => candidate.match.test(text));

  if (food === undefined) {
    return (
      "I can log meals, but this offline sample assistant only recognises a few foods — " +
      "try “log 2 eggs”, “I had rice and dal”, or “log a banana”. " +
      "The real assistant estimates nutrition for anything you describe."
    );
  }

  const quantity = parseQuantity(text);
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: input.context.timeZone,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(new Date()),
  );

  const result = await call(execute, callbacks, calls, "create_food_entry", {
    foodName: quantity === 1 ? food.name : `${food.name} ×${quantity}`,
    mealType: guessMealType(text, hour),
    quantity,
    unit: food.unit,
    calories: Math.round(food.kcal * quantity),
    proteinG: Math.round(food.p * quantity * 10) / 10,
    carbsG: Math.round(food.c * quantity * 10) / 10,
    fatG: Math.round(food.f * quantity * 10) / 10,
  });

  if (!result.ok) return `I couldn't log that: ${result.summary}`;

  const goal = await call(execute, callbacks, calls, "get_active_goal", {});
  const goalData = goal.data as { hasGoal?: boolean; goal?: { dailyCalories: number } };

  const logged = `Logged ${food.name}${quantity === 1 ? "" : ` ×${quantity}`} at ${Math.round(food.kcal * quantity)} kcal.`;

  if (goalData.hasGoal !== true || goalData.goal === undefined) {
    return `${logged} You haven't set a daily target yet — you can add one on the Goals screen.`;
  }

  const today = await call(execute, callbacks, calls, "get_weekly_summary", {
    from: todayIn(input.context.timeZone),
    to: todayIn(input.context.timeZone),
  });
  const consumed =
    (today.data as { dailyAverages?: { calories: number } }).dailyAverages?.calories ?? 0;
  const remaining = Math.round(goalData.goal.dailyCalories - consumed);

  return `${logged} That puts you at ${Math.round(consumed)} of ${goalData.goal.dailyCalories} kcal today, so about ${remaining} left.`;
}

async function listToday(
  input: ChatTurnInput,
  execute: ToolExecutor,
  callbacks: ChatTurnCallbacks,
  calls: ChatToolCall[],
): Promise<string> {
  const today = todayIn(input.context.timeZone);
  const result = await call(execute, callbacks, calls, "list_food_entries", {
    from: today,
    to: today,
  });

  const data = result.data as {
    total: number;
    entries: Array<{ foodName: string; calories: number }>;
  };

  if (data.total === 0) return "You haven't logged anything today yet.";

  const total = Math.round(data.entries.reduce((sum, entry) => sum + entry.calories, 0));
  const list = data.entries
    .slice(0, 8)
    .map((entry) => `- ${entry.foodName} — ${Math.round(entry.calories)} kcal`)
    .join("\n");

  return `You've logged ${data.total} ${data.total === 1 ? "entry" : "entries"} today, ${total} kcal in total:\n\n${list}`;
}

async function activeGoal(
  _input: ChatTurnInput,
  execute: ToolExecutor,
  callbacks: ChatTurnCallbacks,
  calls: ChatToolCall[],
): Promise<string> {
  const result = await call(execute, callbacks, calls, "get_active_goal", {});
  const data = result.data as {
    hasGoal?: boolean;
    goal?: { dailyCalories: number; proteinG: number; carbsG: number; fatG: number };
  };

  if (data.hasGoal !== true || data.goal === undefined) {
    return "You don't have a goal set for today. You can add one on the Goals screen.";
  }

  const { dailyCalories, proteinG, carbsG, fatG } = data.goal;
  return `Your current target is ${dailyCalories} kcal a day, with ${proteinG} g protein, ${carbsG} g carbs and ${fatG} g fat.`;
}

async function weeklySummary(
  input: ChatTurnInput,
  execute: ToolExecutor,
  callbacks: ChatTurnCallbacks,
  calls: ChatToolCall[],
): Promise<string> {
  const to = todayIn(input.context.timeZone);
  const result = await call(execute, callbacks, calls, "get_weekly_summary", {
    from: addDays(to, -6),
    to,
  });

  const data = result.data as {
    dailyAverages: { calories: number; proteinG: number };
    targets: { calories: number } | null;
  };

  const average = Math.round(data.dailyAverages.calories);
  const protein = Math.round(data.dailyAverages.proteinG);

  if (data.targets === null) {
    return `Over the last seven days you averaged ${average} kcal and ${protein} g of protein a day. Set a goal and I can compare that against a target.`;
  }

  const difference = average - Math.round(data.targets.calories);
  const verdict =
    difference > 0
      ? `about ${difference} kcal a day above your ${Math.round(data.targets.calories)} target`
      : `about ${Math.abs(difference)} kcal a day below your ${Math.round(data.targets.calories)} target`;

  return `Over the last seven days you averaged ${average} kcal and ${protein} g of protein a day — ${verdict}.`;
}

function help(): Promise<string> {
  return Promise.resolve(
    "I can log meals and answer questions about what you've eaten. Try:\n\n" +
      "- “log 2 eggs”\n" +
      "- “what did I eat today?”\n" +
      "- “what's my goal?”\n" +
      "- “how did I do this week?”",
  );
}
