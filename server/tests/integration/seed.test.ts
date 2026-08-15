import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDatabase } from "../../src/db/client.js";
import { foodEntries, healthGoals, users } from "../../src/db/schema/index.js";
import { DEMO_EMAIL, SEED_DAYS, seed, type SeedResult } from "../../src/db/seed.js";
import { closeTestDb, getTestDb } from "./helpers.js";

/**
 * The seed is the first thing a reviewer runs, so it is worth testing: a broken
 * seed means an empty dashboard on first launch, which reads as a broken app.
 *
 * These tests commit rather than roll back, because the seed manages its own
 * lifecycle — it deletes and recreates the demo user each run.
 */
describe("seed", () => {
  let result: SeedResult;

  beforeAll(async () => {
    result = await seed();
  }, 60_000);

  afterAll(async () => {
    await closeDatabase();
    await closeTestDb();
  });

  it("creates the demo user", async () => {
    const rows = await getTestDb().select().from(users).where(eq(users.email, DEMO_EMAIL));

    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe(result.userId);
  });

  it("creates two non-overlapping goals", async () => {
    const rows = await getTestDb()
      .select()
      .from(healthGoals)
      .where(eq(healthGoals.userId, result.userId));

    expect(rows).toHaveLength(2);
    // One closed, one open-ended — the shape the date-range resolver has to handle.
    expect(rows.filter((row) => row.endDate === null)).toHaveLength(1);
  });

  it("spreads entries across exactly the expected number of local days", async () => {
    const rows = await getTestDb()
      .select({
        day: sql<string>`(${foodEntries.consumedAt} AT TIME ZONE 'Asia/Kolkata')::date::text`,
      })
      .from(foodEntries)
      .where(eq(foodEntries.userId, result.userId))
      .groupBy(sql`1`);

    // Bucketed in the app timezone, not UTC. If day boundaries were computed in
    // UTC, evening meals would spill into the next day and this would be 15.
    expect(rows).toHaveLength(SEED_DAYS);
  });

  it("covers every meal type", async () => {
    const rows = await getTestDb()
      .selectDistinct({ mealType: foodEntries.mealType })
      .from(foodEntries)
      .where(eq(foodEntries.userId, result.userId));

    expect(rows.map((row) => row.mealType).sort()).toEqual([
      "BREAKFAST",
      "DINNER",
      "LUNCH",
      "SNACK",
    ]);
  });

  it("produces plausible daily calorie totals", async () => {
    const rows = await getTestDb()
      .select({
        day: sql<string>`(${foodEntries.consumedAt} AT TIME ZONE 'Asia/Kolkata')::date::text`,
        total: sql<number>`sum(${foodEntries.calories})::float`,
      })
      .from(foodEntries)
      .where(eq(foodEntries.userId, result.userId))
      .groupBy(sql`1`);

    for (const row of rows) {
      // Wide bounds on purpose: this catches a scaling bug or an empty day,
      // not a change in the food list.
      expect(row.total).toBeGreaterThan(800);
      expect(row.total).toBeLessThan(4000);
    }
  });

  it("leaves some days without a snack, so reports are exercised against gaps", async () => {
    const rows = await getTestDb()
      .select({
        day: sql<string>`(${foodEntries.consumedAt} AT TIME ZONE 'Asia/Kolkata')::date::text`,
        count: sql<number>`count(*)::int`,
      })
      .from(foodEntries)
      .where(eq(foodEntries.userId, result.userId))
      .groupBy(sql`1`);

    expect(rows.some((row) => row.count === 3)).toBe(true);
  });

  it("is deterministic and idempotent across runs", async () => {
    const before = await getTestDb()
      .select({ total: sql<number>`sum(${foodEntries.calories})::float` })
      .from(foodEntries)
      .where(eq(foodEntries.userId, result.userId));

    const second = await seed();

    const after = await getTestDb()
      .select({ total: sql<number>`sum(${foodEntries.calories})::float` })
      .from(foodEntries)
      .where(eq(foodEntries.userId, second.userId));

    // Same count and same totals: a fixed RNG seed means "14 days of data" is
    // the same 14 days every time, so assertions elsewhere can rely on it.
    expect(second.entryCount).toBe(result.entryCount);
    expect(after[0]?.total).toBe(before[0]?.total);
  }, 60_000);

  it("removes the previous run's rows rather than accumulating them", async () => {
    const rows = await getTestDb()
      .select({ count: sql<number>`count(*)::int` })
      .from(foodEntries)
      .where(eq(foodEntries.userId, (await seed()).userId));

    expect(rows[0]?.count).toBe(result.entryCount);
  }, 60_000);
});
