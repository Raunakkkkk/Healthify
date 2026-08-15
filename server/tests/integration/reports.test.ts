import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { API_PREFIX, createApp } from "../../src/app.js";
import { closeDatabase } from "../../src/db/client.js";
import { closeTestDb } from "./helpers.js";

/**
 * Reports, against a real Postgres.
 *
 * This suite exists because reports are the part of this application that was
 * most wrong before, and wrong in a way no type checker can catch: the numbers
 * were plausible. Every assertion here is a hand-computed expected value rather
 * than a shape check, because a report that returns the right *shape* and the
 * wrong *total* is precisely the failure being guarded against.
 *
 * Each test registers its own user, so the aggregates are computed over a data
 * set the test fully controls and no other test can perturb.
 */
const app = createApp();

interface Actor {
  token: string;
  userId: string;
}

let counter = 0;

async function registerActor(): Promise<Actor> {
  counter += 1;
  const response = await request(app)
    .post(`${API_PREFIX}/auth/register`)
    .send({
      name: "Report Test User",
      email: `report-test-${counter}-${Date.now()}@example.com`,
      password: "correct horse battery",
    });

  expect(response.status).toBe(201);
  return { token: response.body.token, userId: response.body.user.id };
}

function as(actor: Actor) {
  const auth = (req: request.Test) => req.set("Authorization", `Bearer ${actor.token}`);
  return {
    get: (path: string) => auth(request(app).get(`${API_PREFIX}${path}`)),
    post: (path: string) => auth(request(app).post(`${API_PREFIX}${path}`)),
  };
}

interface EntryOverrides {
  calories?: number;
  consumedAt: string;
  micronutrients?: Record<string, number>;
  mealType?: string;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
}

async function addEntry(actor: Actor, overrides: EntryOverrides): Promise<void> {
  const response = await as(actor)
    .post("/food-entries")
    .send({
      foodName: "Test meal",
      mealType: overrides.mealType ?? "LUNCH",
      quantity: 1,
      unit: "plate",
      calories: overrides.calories ?? 100,
      proteinG: overrides.proteinG ?? 0,
      carbsG: overrides.carbsG ?? 0,
      fatG: overrides.fatG ?? 0,
      consumedAt: overrides.consumedAt,
      ...(overrides.micronutrients === undefined
        ? {}
        : { micronutrients: overrides.micronutrients }),
    });

  expect(response.status).toBe(201);
}

async function addGoal(
  actor: Actor,
  goal: { dailyCalories: number; startDate: string; endDate?: string | null },
): Promise<void> {
  const response = await as(actor)
    .post("/goals")
    .send({
      dailyCalories: goal.dailyCalories,
      proteinG: 100,
      carbsG: 200,
      fatG: 50,
      startDate: goal.startDate,
      endDate: goal.endDate ?? null,
    });

  expect(response.status).toBe(201);
}

/** The calories reported for one calendar day, or undefined if absent. */
function caloriesOn(
  rows: Array<{ date: string; calories: number }>,
  date: string,
): number | undefined {
  return rows.find((row) => row.date === date)?.calories;
}

let alice: Actor;

beforeAll(async () => {
  alice = await registerActor();
}, 60_000);

afterAll(async () => {
  await closeDatabase();
  await closeTestDb();
});

describe("timezone bucketing — the regression test for defect 3.1", () => {
  /*
    One fixed pair of instants, read through three zones.

    E — 2026-03-10T02:00:00Z
        Asia/Kolkata     07:30 on the 10th
        America/New_York 21:00 on the *9th*
        Pacific/Kiritimati 16:00 on the 10th

    L — 2026-03-10T18:00:00Z  ← the 23:30 IST meal the plan names explicitly
        Asia/Kolkata     23:30 on the 10th
        America/New_York 14:00 on the 10th
        Pacific/Kiritimati 08:00 on the *11th*

    The old implementation grouped in UTC regardless of the requested zone, so
    it answered the same way for all three. Each assertion below is a different
    answer, which is only possible if `tz` genuinely drives the bucketing.
  */
  const EARLY = "2026-03-10T02:00:00Z";
  const LATE = "2026-03-10T18:00:00Z";

  let actor: Actor;

  beforeAll(async () => {
    actor = await registerActor();
    await addEntry(actor, { consumedAt: EARLY, calories: 100 });
    await addEntry(actor, { consumedAt: LATE, calories: 300 });
  }, 30_000);

  it("keeps a 23:30 meal on its own day in Asia/Kolkata", async () => {
    const response = await as(actor).get(
      "/reports/calories?from=2026-03-09&to=2026-03-11&tz=Asia/Kolkata",
    );

    expect(response.status).toBe(200);
    expect(caloriesOn(response.body, "2026-03-09")).toBe(0);
    expect(caloriesOn(response.body, "2026-03-10")).toBe(400);
    expect(caloriesOn(response.body, "2026-03-11")).toBe(0);
  });

  it("moves the early meal to the previous day in America/New_York", async () => {
    const response = await as(actor).get(
      "/reports/calories?from=2026-03-09&to=2026-03-11&tz=America/New_York",
    );

    expect(response.status).toBe(200);
    expect(caloriesOn(response.body, "2026-03-09")).toBe(100);
    expect(caloriesOn(response.body, "2026-03-10")).toBe(300);
    expect(caloriesOn(response.body, "2026-03-11")).toBe(0);
  });

  it("moves the late meal to the next day in Pacific/Kiritimati", async () => {
    const response = await as(actor).get(
      "/reports/calories?from=2026-03-09&to=2026-03-11&tz=Pacific/Kiritimati",
    );

    expect(response.status).toBe(200);
    expect(caloriesOn(response.body, "2026-03-09")).toBe(0);
    expect(caloriesOn(response.body, "2026-03-10")).toBe(100);
    expect(caloriesOn(response.body, "2026-03-11")).toBe(300);
  });

  it("counts every entry exactly once in each zone", async () => {
    // A boundary bug that double-counts is as bad as one that drops, and a
    // per-day assertion alone would not catch a day outside the range.
    for (const tz of ["Asia/Kolkata", "America/New_York", "Pacific/Kiritimati"]) {
      const response = await as(actor).get(
        `/reports/calories?from=2026-03-01&to=2026-03-31&tz=${encodeURIComponent(tz)}`,
      );

      const total = response.body.reduce(
        (sum: number, row: { calories: number }) => sum + row.calories,
        0,
      );
      expect(total, `total for ${tz}`).toBe(400);
    }
  });

  it("rejects a timezone that is not a real IANA zone", async () => {
    const response = await as(alice).get(
      "/reports/calories?from=2026-03-09&to=2026-03-11&tz=Mars/Olympus_Mons",
    );

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("falls back to the configured zone rather than UTC when tz is omitted", async () => {
    // APP_TIMEZONE defaults to Asia/Kolkata, so omitting `tz` must give the
    // Kolkata answer — not the UTC one, which is the bug this guards.
    const response = await as(actor).get("/reports/calories?from=2026-03-09&to=2026-03-11");

    expect(response.status).toBe(200);
    expect(caloriesOn(response.body, "2026-03-10")).toBe(400);
  });
});

describe("gap filling", () => {
  let actor: Actor;

  beforeAll(async () => {
    actor = await registerActor();
    await addEntry(actor, { consumedAt: "2026-05-01T06:00:00Z", calories: 500 });
    await addEntry(actor, { consumedAt: "2026-05-05T06:00:00Z", calories: 700 });
  }, 30_000);

  it("returns a row for every day in the range, not only days with entries", async () => {
    const response = await as(actor).get(
      "/reports/calories?from=2026-05-01&to=2026-05-07&tz=Asia/Kolkata",
    );

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(7);
    expect(response.body.map((row: { date: string }) => row.date)).toEqual([
      "2026-05-01",
      "2026-05-02",
      "2026-05-03",
      "2026-05-04",
      "2026-05-05",
      "2026-05-06",
      "2026-05-07",
    ]);
  });

  it("reports an empty day as a real zero with a zero entry count", async () => {
    const response = await as(actor).get(
      "/reports/calories?from=2026-05-01&to=2026-05-07&tz=Asia/Kolkata",
    );

    const empty = response.body.find((row: { date: string }) => row.date === "2026-05-03");
    expect(empty).toMatchObject({ calories: 0, entryCount: 0, proteinG: 0, carbsG: 0, fatG: 0 });
  });

  it("includes both range endpoints", async () => {
    const response = await as(actor).get(
      "/reports/calories?from=2026-05-01&to=2026-05-05&tz=Asia/Kolkata",
    );

    expect(caloriesOn(response.body, "2026-05-01")).toBe(500);
    expect(caloriesOn(response.body, "2026-05-05")).toBe(700);
  });

  it("returns a single row for a one-day range", async () => {
    const response = await as(actor).get(
      "/reports/calories?from=2026-05-01&to=2026-05-01&tz=Asia/Kolkata",
    );

    expect(response.body).toHaveLength(1);
    expect(response.body[0].calories).toBe(500);
  });

  it("rejects an inverted range instead of silently returning nothing", async () => {
    const response = await as(actor).get("/reports/calories?from=2026-05-07&to=2026-05-01");

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("macro aggregation", () => {
  let actor: Actor;

  beforeAll(async () => {
    actor = await registerActor();
    await addEntry(actor, {
      consumedAt: "2026-06-01T06:00:00Z",
      calories: 400,
      proteinG: 30,
      carbsG: 40,
      fatG: 10,
    });
    await addEntry(actor, {
      consumedAt: "2026-06-01T12:00:00Z",
      calories: 600,
      proteinG: 20,
      carbsG: 60,
      fatG: 25,
    });
    await addEntry(actor, {
      consumedAt: "2026-06-02T12:00:00Z",
      calories: 300,
      proteinG: 10,
      carbsG: 20,
      fatG: 5,
    });
  }, 30_000);

  it("sums macros per day", async () => {
    const response = await as(actor).get(
      "/reports/macros?from=2026-06-01&to=2026-06-02&groupBy=day&tz=Asia/Kolkata",
    );

    expect(response.status).toBe(200);
    expect(response.body[0]).toMatchObject({
      date: "2026-06-01",
      calories: 1000,
      proteinG: 50,
      carbsG: 100,
      fatG: 35,
      entryCount: 2,
    });
    expect(response.body[1]).toMatchObject({ date: "2026-06-02", calories: 300, entryCount: 1 });
  });

  it("sums macros across the whole range when grouping by total", async () => {
    const response = await as(actor).get(
      "/reports/macros?from=2026-06-01&to=2026-06-02&groupBy=total&tz=Asia/Kolkata",
    );

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      calories: 1300,
      proteinG: 60,
      carbsG: 120,
      fatG: 40,
    });
  });

  it("rejects an unknown grouping rather than falling back to a default", async () => {
    const response = await as(actor).get(
      "/reports/macros?from=2026-06-01&to=2026-06-02&groupBy=week",
    );

    expect(response.status).toBe(422);
  });
});

describe("micronutrients", () => {
  let actor: Actor;

  beforeAll(async () => {
    actor = await registerActor();
    // Deliberately partial and overlapping: one entry carries iron and sodium,
    // the other sodium and fiber. Sodium must sum across both; the nine keys
    // nobody logged must still appear.
    await addEntry(actor, {
      consumedAt: "2026-07-01T06:00:00Z",
      micronutrients: { iron_mg: 4, sodium_mg: 500 },
    });
    await addEntry(actor, {
      consumedAt: "2026-07-01T12:00:00Z",
      micronutrients: { sodium_mg: 400, fiber_g: 6 },
    });
  }, 30_000);

  it("sums a key that appears in some entries and not others", async () => {
    const response = await as(actor).get(
      "/reports/micros?from=2026-07-01&to=2026-07-01&tz=Asia/Kolkata",
    );

    expect(response.status).toBe(200);
    const sodium = response.body.find((row: { key: string }) => row.key === "sodium_mg");
    expect(sodium.total).toBe(900);
  });

  it("returns every catalog key, so a nutrient nobody logged reads as zero", async () => {
    const response = await as(actor).get(
      "/reports/micros?from=2026-07-01&to=2026-07-01&tz=Asia/Kolkata",
    );

    expect(response.body).toHaveLength(12);
    const calcium = response.body.find((row: { key: string }) => row.key === "calcium_mg");
    expect(calcium).toMatchObject({ total: 0, dailyAverage: 0 });
    // Labels and units travel with the row so the client never hardcodes them.
    expect(calcium.unit).toBe("mg");
    expect(calcium.label).toBeTruthy();
  });

  it("divides by the real range length — the regression test for defect 3.2", async () => {
    // 900 mg of sodium over a 30-day range is 30 mg/day. The previous
    // implementation divided by a hard-coded 7 and would answer 128.57.
    const response = await as(actor).get(
      "/reports/micros?from=2026-06-15&to=2026-07-14&tz=Asia/Kolkata",
    );

    const sodium = response.body.find((row: { key: string }) => row.key === "sodium_mg");
    expect(sodium.total).toBe(900);
    expect(sodium.dailyAverage).toBe(30);
  });

  it("scales the average with the range rather than holding it fixed", async () => {
    const week = await as(actor).get("/reports/micros?from=2026-07-01&to=2026-07-07");
    const fortnight = await as(actor).get("/reports/micros?from=2026-07-01&to=2026-07-14");

    const sodiumIn = (body: Array<{ key: string; dailyAverage: number }>) =>
      body.find((row) => row.key === "sodium_mg")?.dailyAverage;

    expect(sodiumIn(week.body)).toBeCloseTo(900 / 7, 1);
    expect(sodiumIn(fortnight.body)).toBeCloseTo(900 / 14, 1);
  });

  it("counts a one-day range as one day, not zero", async () => {
    // The divisor is a denominator; an off-by-one here is a division by zero.
    const response = await as(actor).get("/reports/micros?from=2026-07-01&to=2026-07-01");

    const sodium = response.body.find((row: { key: string }) => row.key === "sodium_mg");
    expect(sodium.dailyAverage).toBe(900);
  });
});

describe("goal comparison", () => {
  it("returns null targets and null progress when no goal covers the range", async () => {
    // The divide-by-zero case. Zero would read as "you hit none of your target"
    // and Infinity would render as garbage; null is the only honest answer.
    const actor = await registerActor();
    await addEntry(actor, { consumedAt: "2026-09-01T06:00:00Z", calories: 500 });

    const response = await as(actor).get(
      "/reports/goals?from=2026-09-01&to=2026-09-03&tz=Asia/Kolkata",
    );

    expect(response.status).toBe(200);
    expect(response.body.targets).toBeNull();
    expect(response.body.progress.calories).toBeNull();
    expect(response.body.averages.calories).toBeGreaterThan(0);
    expect(response.body.daily.every((row: { target: unknown }) => row.target === null)).toBe(true);
  });

  it("resolves the goal per day — the regression test for defect 3.3", async () => {
    // Two consecutive goals inside one range. A single "currently active goal"
    // would compare every day against 2500; the correct answer changes at the
    // boundary.
    const actor = await registerActor();
    await addGoal(actor, {
      dailyCalories: 2000,
      startDate: "2026-10-01",
      endDate: "2026-10-02",
    });
    await addGoal(actor, {
      dailyCalories: 2500,
      startDate: "2026-10-03",
      endDate: "2026-10-04",
    });

    const response = await as(actor).get(
      "/reports/goals?from=2026-10-01&to=2026-10-04&tz=Asia/Kolkata",
    );

    expect(response.status).toBe(200);
    expect(
      response.body.daily.map(
        (row: { target: { calories: number } | null }) => row.target?.calories,
      ),
    ).toEqual([2000, 2000, 2500, 2500]);
  });

  it("leaves days outside every goal without a target instead of borrowing one", async () => {
    const actor = await registerActor();
    await addGoal(actor, {
      dailyCalories: 2000,
      startDate: "2026-11-02",
      endDate: "2026-11-03",
    });

    const response = await as(actor).get(
      "/reports/goals?from=2026-11-01&to=2026-11-04&tz=Asia/Kolkata",
    );

    expect(
      response.body.daily.map(
        (row: { target: { calories: number } | null }) => row.target?.calories ?? null,
      ),
    ).toEqual([null, 2000, 2000, null]);
  });

  it("averages the target over days it applied, not over the whole range", async () => {
    // Two of four days carry a 2000 target. Averaging over four days would
    // report a 1000 target, which was never anyone's goal.
    const actor = await registerActor();
    await addGoal(actor, {
      dailyCalories: 2000,
      startDate: "2026-11-02",
      endDate: "2026-11-03",
    });

    const response = await as(actor).get(
      "/reports/goals?from=2026-11-01&to=2026-11-04&tz=Asia/Kolkata",
    );

    expect(response.body.targets.calories).toBe(2000);
  });

  it("computes progress as a fraction of the target", async () => {
    const actor = await registerActor();
    await addGoal(actor, { dailyCalories: 2000, startDate: "2026-12-01", endDate: "2026-12-01" });
    await addEntry(actor, { consumedAt: "2026-12-01T06:00:00Z", calories: 1000 });

    const response = await as(actor).get(
      "/reports/goals?from=2026-12-01&to=2026-12-01&tz=Asia/Kolkata",
    );

    expect(response.body.averages.calories).toBe(1000);
    expect(response.body.targets.calories).toBe(2000);
    expect(response.body.progress.calories).toBe(0.5);
  });

  it("does not double-count entries when a goal covers the range", async () => {
    // The goal join is a LEFT JOIN against a table that could fan out. It
    // cannot, because of the overlap exclusion constraint — this asserts that
    // property from the outside.
    const actor = await registerActor();
    await addGoal(actor, { dailyCalories: 2000, startDate: "2027-01-01", endDate: null });
    await addEntry(actor, { consumedAt: "2027-01-01T06:00:00Z", calories: 750 });

    const response = await as(actor).get(
      "/reports/goals?from=2027-01-01&to=2027-01-01&tz=Asia/Kolkata",
    );

    expect(response.body.daily[0].actual.calories).toBe(750);
  });
});

describe("daily summary", () => {
  it("reports totals, the active goal and today's meals in one response", async () => {
    const actor = await registerActor();
    await addGoal(actor, { dailyCalories: 2000, startDate: "2027-02-01", endDate: "2027-02-01" });
    await addEntry(actor, {
      consumedAt: "2027-02-01T06:00:00Z",
      calories: 400,
      mealType: "BREAKFAST",
    });
    await addEntry(actor, {
      consumedAt: "2027-02-01T13:00:00Z",
      calories: 600,
      mealType: "LUNCH",
    });

    const response = await as(actor).get("/reports/summary?date=2027-02-01&tz=Asia/Kolkata");

    expect(response.status).toBe(200);
    expect(response.body.hasGoal).toBe(true);
    expect(response.body.consumed.calories).toBe(1000);
    expect(response.body.remainingCalories).toBe(1000);
    expect(response.body.progress.calories).toBe(0.5);
    expect(response.body.mealsToday).toHaveLength(2);
    expect(response.body.byMealType.BREAKFAST.calories).toBe(400);
    expect(response.body.byMealType.LUNCH.calories).toBe(600);
    expect(response.body.byMealType.DINNER.calories).toBe(0);
  });

  it("keeps the listed meals and the totals in agreement across a day boundary", async () => {
    // The summary computes totals with one query and lists meals with another.
    // If they used different bounds they would disagree exactly at the edges,
    // which is the hardest kind of bug to notice in a screenshot.
    const actor = await registerActor();
    await addEntry(actor, { consumedAt: "2027-03-01T18:00:00Z", calories: 300 }); // 23:30 IST
    await addEntry(actor, { consumedAt: "2027-03-01T19:00:00Z", calories: 200 }); // 00:30 IST, next day

    const response = await as(actor).get("/reports/summary?date=2027-03-01&tz=Asia/Kolkata");

    expect(response.body.consumed.calories).toBe(300);
    expect(response.body.mealsToday).toHaveLength(1);

    const listed = response.body.mealsToday.reduce(
      (sum: number, entry: { calories: number }) => sum + entry.calories,
      0,
    );
    expect(listed).toBe(response.body.consumed.calories);
  });

  it("reports no goal without failing, and offers no misleading progress", async () => {
    const actor = await registerActor();
    await addEntry(actor, { consumedAt: "2027-04-01T06:00:00Z", calories: 500 });

    const response = await as(actor).get("/reports/summary?date=2027-04-01&tz=Asia/Kolkata");

    expect(response.status).toBe(200);
    expect(response.body.hasGoal).toBe(false);
    expect(response.body.goal).toBeNull();
    expect(response.body.remainingCalories).toBeNull();
    expect(response.body.progress.calories).toBeNull();
    expect(response.body.consumed.calories).toBe(500);
  });

  it("echoes the timezone it used, so the client can tell which day it means", async () => {
    const response = await as(alice).get("/reports/summary?date=2027-04-01&tz=America/New_York");

    expect(response.body.timeZone).toBe("America/New_York");
    expect(response.body.date).toBe("2027-04-01");
  });
});

describe("report isolation", () => {
  it("never aggregates another user's entries", async () => {
    const mallory = await registerActor();
    const victim = await registerActor();

    await addEntry(victim, { consumedAt: "2027-05-01T06:00:00Z", calories: 900 });

    const response = await as(mallory).get(
      "/reports/calories?from=2027-05-01&to=2027-05-01&tz=Asia/Kolkata",
    );

    expect(response.status).toBe(200);
    expect(response.body[0].calories).toBe(0);
  });

  it("requires authentication on every report endpoint", async () => {
    for (const path of [
      "/reports/summary",
      "/reports/calories?from=2027-05-01&to=2027-05-01",
      "/reports/macros?from=2027-05-01&to=2027-05-01",
      "/reports/micros?from=2027-05-01&to=2027-05-01",
      "/reports/goals?from=2027-05-01&to=2027-05-01",
    ]) {
      const response = await request(app).get(`${API_PREFIX}${path}`);
      expect(response.status, path).toBe(401);
    }
  });
});
