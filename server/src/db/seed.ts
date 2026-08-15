import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { MEAL_TYPES, type MealType } from "@healthify/shared";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { addDays, zonedDateString, zonedWallClockToUtc } from "../lib/timezone.js";
import { closeDatabase, getDb } from "./client.js";
import { MEAL_HOURS, SEED_FOODS } from "./seed-data.js";
import { foodEntries, healthGoals, users } from "./schema/index.js";

export const DEMO_EMAIL = "demo@healthify.app";
export const DEMO_PASSWORD = "demo1234";
export const SEED_DAYS = 14;

/**
 * Deterministic PRNG (mulberry32).
 *
 * `Math.random` would make the seed different on every run, so a test could
 * pass locally and fail in CI for reasons unrelated to the code. A fixed seed
 * means "14 days of data" is the same 14 days every time, and assertions can
 * name exact totals.
 */
function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(items: readonly T[], random: () => number): T {
  // Non-null assertion avoided: an empty array is a programming error here, so
  // fail with a message rather than returning undefined into the insert.
  const item = items[Math.floor(random() * items.length)];
  if (item === undefined) throw new Error("Cannot pick from an empty list.");
  return item;
}

export interface SeedResult {
  userId: string;
  entryCount: number;
  goalCount: number;
  firstDate: string;
  lastDate: string;
}

export async function seed(): Promise<SeedResult> {
  const db = getDb();
  const timeZone = env.APP_TIMEZONE;
  const random = createRandom(20260815);

  // Re-seeding is a normal thing to do while developing, so start from a clean
  // slate. The cascade removes goals, entries, images and chat messages, which
  // is also a live check that the foreign keys are wired correctly.
  await db.delete(users).where(eq(users.email, DEMO_EMAIL));

  const [user] = await db
    .insert(users)
    .values({
      name: "Demo User",
      email: DEMO_EMAIL,
      passwordHash: await bcrypt.hash(DEMO_PASSWORD, 10),
    })
    .returning();

  if (user === undefined) throw new Error("Failed to insert the demo user.");

  const today = zonedDateString(new Date(), timeZone);
  const firstDate = addDays(today, -(SEED_DAYS - 1));

  // Two goals, adjacent and non-overlapping. The older one is closed; the
  // current one is open-ended. This exercises the date-range resolution the
  // reports depend on, and would trip the overlap constraint if the boundaries
  // were wrong by even a day.
  const previousGoalStart = addDays(firstDate, -30);
  const previousGoalEnd = addDays(firstDate, -1);

  const goalRows = await db
    .insert(healthGoals)
    .values([
      {
        userId: user.id,
        dailyCalories: 2200,
        proteinG: 130,
        carbsG: 240,
        fatG: 70,
        targetWeightKg: 78,
        startDate: previousGoalStart,
        endDate: previousGoalEnd,
      },
      {
        userId: user.id,
        dailyCalories: 2400,
        proteinG: 150,
        carbsG: 250,
        fatG: 75,
        targetWeightKg: 75,
        startDate: firstDate,
        endDate: null,
      },
    ])
    .returning();

  const entries: (typeof foodEntries.$inferInsert)[] = [];

  for (let dayOffset = 0; dayOffset < SEED_DAYS; dayOffset += 1) {
    const date = addDays(firstDate, dayOffset);
    const [year, month, day] = date.split("-").map(Number);

    for (const mealType of MEAL_TYPES) {
      // Skip the occasional snack so the data has gaps — a report that only
      // ever sees complete days is not being tested properly.
      if (mealType === "SNACK" && random() < 0.3) continue;

      const food = pick(SEED_FOODS[mealType as MealType], random);
      // +/- 15% so the calorie trend line is not a flat repeat.
      const variation = 0.85 + random() * 0.3;
      const scale = (value: number): number => Math.round(value * variation * 10) / 10;

      const micronutrients = Object.fromEntries(
        Object.entries(food.micronutrients).map(([key, value]) => [key, scale(value)]),
      );

      entries.push({
        userId: user.id,
        foodName: food.foodName,
        mealType,
        quantity: food.quantity,
        unit: food.unit,
        calories: scale(food.calories),
        proteinG: scale(food.proteinG),
        carbsG: scale(food.carbsG),
        fatG: scale(food.fatG),
        micronutrients,
        consumedAt: zonedWallClockToUtc(
          {
            year: year ?? 1970,
            month: month ?? 1,
            day: day ?? 1,
            hour: MEAL_HOURS[mealType],
            minute: Math.floor(random() * 60),
          },
          timeZone,
        ),
        source: "MANUAL",
      });
    }
  }

  await db.insert(foodEntries).values(entries);

  return {
    userId: user.id,
    entryCount: entries.length,
    goalCount: goalRows.length,
    firstDate,
    lastDate: today,
  };
}

/** Only runs the seed when invoked directly, so tests can import `seed()`. */
const invokedDirectly = process.argv[1]?.replace(/\\/g, "/").endsWith("/db/seed.ts") ?? false;

if (invokedDirectly) {
  seed()
    .then(async (result) => {
      logger.info(result, "Seed complete");
      // The operator ran this by hand and needs the credentials, which must
      // not depend on LOG_LEVEL.
      console.log(
        `\nSeeded ${result.entryCount} entries and ${result.goalCount} goals ` +
          `across ${SEED_DAYS} days (${result.firstDate} to ${result.lastDate}).\n` +
          `Sign in with ${DEMO_EMAIL} / ${DEMO_PASSWORD}\n`,
      );
      await closeDatabase();
    })
    .catch(async (error: unknown) => {
      logger.error({ err: error }, "Seed failed");
      console.error(error instanceof Error ? error.message : error);
      await closeDatabase();
      process.exit(1);
    });
}
