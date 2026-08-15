import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { API_PREFIX, createApp } from "../../src/app.js";
import { closeDatabase } from "../../src/db/client.js";
import { closeTestDb } from "./helpers.js";

/**
 * One user's whole journey, in order, as a single test.
 *
 * Every other suite here is organised by endpoint, which is the right shape for
 * finding a bug but the wrong shape for noticing that the *sequence* is broken.
 * A per-endpoint suite can be entirely green while signing up leaves you with a
 * token the entries route rejects, or while logging a meal never reaches the
 * dashboard — because nothing ever ran the steps one after another against the
 * same account.
 *
 * So the steps share state on purpose, and each one asserts what the previous
 * step should have changed. If step four fails, the useful information is that
 * one through three passed.
 *
 * The timezone is pinned to a zone well ahead of UTC. A late-evening meal there
 * is already "tomorrow" in UTC, so a report that quietly buckets in UTC files
 * it on the wrong day and the totals below do not add up — this is defect 3.1
 * asserted from the outside, through the same requests the browser makes.
 */

const app = createApp();
const TZ = "Asia/Kolkata";

/** 22:30 in Kolkata on the 15th — which is 17:00 UTC, still the 15th. */
const BREAKFAST_AT = "2026-08-15T02:30:00.000Z"; // 08:00 local
/** 23:30 local on the 15th is 18:00 UTC — the boundary case. */
const LATE_DINNER_AT = "2026-08-15T18:00:00.000Z";

const DAY = "2026-08-15";

interface Journey {
  token: string;
  userId: string;
  email: string;
  goalId: string;
  breakfastId: string;
  dinnerId: string;
}

const journey = {} as Journey;

function authed(method: "get" | "post" | "patch" | "delete", path: string) {
  return request(app)
    [method](`${API_PREFIX}${path}`)
    .set("Authorization", `Bearer ${journey.token}`);
}

beforeAll(() => {
  journey.email = `journey-${Date.now()}@example.com`;
});

afterAll(async () => {
  await closeDatabase();
  await closeTestDb();
});

describe("a new user's first session, start to finish", () => {
  it("1. registers and is issued a usable token", async () => {
    const response = await request(app).post(`${API_PREFIX}/auth/register`).send({
      name: "Journey User",
      email: journey.email,
      password: "correct horse battery",
    });

    expect(response.status).toBe(201);
    expect(response.body.token).toEqual(expect.any(String));
    // The password hash must never leave the database, in any shape.
    expect(JSON.stringify(response.body)).not.toContain("passwordHash");
    expect(JSON.stringify(response.body)).not.toContain("correct horse battery");

    journey.token = response.body.token;
    journey.userId = response.body.user.id;
  });

  it("2. sees an empty dashboard with no goal, rather than an error", async () => {
    const response = await authed("get", `/reports/summary?date=${DAY}&tz=${TZ}`);

    expect(response.status).toBe(200);
    expect(response.body.hasGoal).toBe(false);
    // A brand-new account is not a failure state. Zeros and nulls, not a 404.
    expect(response.body.consumed.calories).toBe(0);
    expect(response.body.progress.calories).toBeNull();
    expect(response.body.mealsToday).toEqual([]);
  });

  it("3. sets a daily goal", async () => {
    const response = await authed("post", "/goals").send({
      dailyCalories: 2400,
      proteinG: 150,
      carbsG: 250,
      fatG: 75,
      startDate: "2026-08-01",
    });

    expect(response.status).toBe(201);
    journey.goalId = response.body.id;
  });

  it("4. now sees the goal on the dashboard, with progress at zero", async () => {
    const response = await authed("get", `/reports/summary?date=${DAY}&tz=${TZ}`);

    expect(response.body.hasGoal).toBe(true);
    expect(response.body.goal.dailyCalories).toBe(2400);
    // Zero of a real target, which is a different fact from "no target".
    expect(response.body.progress.calories).toBe(0);
    expect(response.body.remainingCalories).toBe(2400);
  });

  it("5. logs breakfast", async () => {
    const response = await authed("post", "/food-entries").send({
      foodName: "Poha",
      mealType: "BREAKFAST",
      quantity: 1,
      unit: "bowl",
      calories: 350,
      proteinG: 7,
      carbsG: 62,
      fatG: 8,
      consumedAt: BREAKFAST_AT,
    });

    expect(response.status).toBe(201);
    expect(response.body.source).toBe("MANUAL");
    expect(response.body.aiConfidence).toBeNull();
    journey.breakfastId = response.body.id;
  });

  it("6. the dashboard moves", async () => {
    const response = await authed("get", `/reports/summary?date=${DAY}&tz=${TZ}`);

    expect(response.body.consumed.calories).toBe(350);
    expect(response.body.consumed.proteinG).toBe(7);
    expect(response.body.remainingCalories).toBe(2050);
    expect(response.body.mealsToday).toHaveLength(1);
    expect(response.body.byMealType.BREAKFAST.calories).toBe(350);
    expect(response.body.byMealType.LUNCH.calories).toBe(0);
  });

  it("7. logs a late dinner that UTC would file on the following day", async () => {
    // 23:30 in Kolkata on the 15th is 18:00 UTC on the 15th — but only just.
    // Any bucketing that drops the timezone puts this meal on the 16th.
    const response = await authed("post", "/food-entries").send({
      foodName: "Dal and rice",
      mealType: "DINNER",
      quantity: 1,
      unit: "plate",
      calories: 620,
      proteinG: 22,
      carbsG: 95,
      fatG: 12,
      consumedAt: LATE_DINNER_AT,
    });

    expect(response.status).toBe(201);
    journey.dinnerId = response.body.id;
  });

  it("8. counts the late meal on the day it was eaten, locally", async () => {
    const today = await authed("get", `/reports/summary?date=${DAY}&tz=${TZ}`);
    expect(today.body.consumed.calories).toBe(970);
    expect(today.body.mealsToday).toHaveLength(2);

    const tomorrow = await authed("get", `/reports/summary?date=2026-08-16&tz=${TZ}`);
    expect(tomorrow.body.consumed.calories).toBe(0);
  });

  it("9. the calorie trend reflects both meals on the same day", async () => {
    const response = await authed(
      "get",
      `/reports/calories?from=2026-08-14&to=2026-08-16&tz=${TZ}`,
    );

    expect(response.status).toBe(200);
    // Gap-filled, so all three days are present whether or not they hold data.
    expect(response.body).toHaveLength(3);

    const byDate = Object.fromEntries(
      (response.body as Array<{ date: string; calories: number; entryCount: number }>).map(
        (point) => [point.date, point],
      ),
    );

    expect(byDate[DAY]).toMatchObject({ calories: 970, entryCount: 2 });
    // A real zero, not a missing key — the difference the gap fill exists for.
    expect(byDate["2026-08-14"]).toMatchObject({ calories: 0, entryCount: 0 });
    expect(byDate["2026-08-16"]).toMatchObject({ calories: 0, entryCount: 0 });
  });

  it("10. the goal comparison measures the day against the goal set in step 3", async () => {
    const response = await authed("get", `/reports/goals?from=${DAY}&to=${DAY}&tz=${TZ}`);

    expect(response.body.targets.calories).toBe(2400);
    expect(response.body.averages.calories).toBe(970);

    // Ratios are rounded to two decimals server-side — 1% resolution, which is
    // finer than the whole percentages every screen renders. Asserting the
    // unrounded 0.404166… would be demanding precision the API does not offer
    // and no caller uses.
    expect(response.body.progress.calories).toBe(0.4);
  });

  it("11. corrects the dinner, and every report follows", async () => {
    const patched = await authed("patch", `/food-entries/${journey.dinnerId}`).send({
      calories: 500,
    });
    expect(patched.status).toBe(200);

    const summary = await authed("get", `/reports/summary?date=${DAY}&tz=${TZ}`);
    expect(summary.body.consumed.calories).toBe(850);

    const trend = await authed("get", `/reports/calories?from=${DAY}&to=${DAY}&tz=${TZ}`);
    expect(trend.body[0].calories).toBe(850);
  });

  it("12. deletes breakfast, and the totals come back down", async () => {
    const removed = await authed("delete", `/food-entries/${journey.breakfastId}`);
    expect(removed.status).toBe(204);

    const summary = await authed("get", `/reports/summary?date=${DAY}&tz=${TZ}`);
    expect(summary.body.consumed.calories).toBe(500);
    expect(summary.body.mealsToday).toHaveLength(1);
    expect(summary.body.byMealType.BREAKFAST.calories).toBe(0);
  });

  it("13. signs in again and finds everything still there", async () => {
    // The session, not just the row: a fresh token from a fresh login must
    // reach the same data, which is what makes the account durable rather than
    // the request happening to reuse an in-memory user.
    const login = await request(app)
      .post(`${API_PREFIX}/auth/login`)
      .send({ email: journey.email, password: "correct horse battery" });

    expect(login.status).toBe(200);
    expect(login.body.user.id).toBe(journey.userId);

    const summary = await request(app)
      .get(`${API_PREFIX}/reports/summary?date=${DAY}&tz=${TZ}`)
      .set("Authorization", `Bearer ${login.body.token}`);

    expect(summary.body.consumed.calories).toBe(500);
    expect(summary.body.goal.id).toBe(journey.goalId);
  });
});
