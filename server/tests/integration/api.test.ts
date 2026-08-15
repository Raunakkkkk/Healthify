import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { API_PREFIX, createApp } from "../../src/app.js";
import { closeDatabase } from "../../src/db/client.js";
import { closeTestDb } from "./helpers.js";

/**
 * The API driven end to end against a real Postgres.
 *
 * These commit rather than roll back, because each request runs in its own
 * connection from the pool and cannot see an uncommitted outer transaction.
 * Isolation instead comes from every test creating its own user — which is also
 * what makes the cross-user checks below meaningful.
 */
const app = createApp();

interface Actor {
  token: string;
  userId: string;
  email: string;
}

let counter = 0;

async function registerActor(): Promise<Actor> {
  counter += 1;
  const email = `api-test-${counter}-${Date.now()}@example.com`;

  const response = await request(app).post(`${API_PREFIX}/auth/register`).send({
    name: "API Test User",
    email,
    password: "correct horse battery",
  });

  expect(response.status).toBe(201);
  return { token: response.body.token, userId: response.body.user.id, email };
}

function as(actor: Actor) {
  return {
    get: (path: string) =>
      request(app).get(`${API_PREFIX}${path}`).set("Authorization", `Bearer ${actor.token}`),
    post: (path: string) =>
      request(app).post(`${API_PREFIX}${path}`).set("Authorization", `Bearer ${actor.token}`),
    patch: (path: string) =>
      request(app).patch(`${API_PREFIX}${path}`).set("Authorization", `Bearer ${actor.token}`),
    delete: (path: string) =>
      request(app).delete(`${API_PREFIX}${path}`).set("Authorization", `Bearer ${actor.token}`),
  };
}

const validEntry = {
  foodName: "Test meal",
  mealType: "LUNCH",
  quantity: 1,
  unit: "plate",
  calories: 500,
  proteinG: 20,
  carbsG: 60,
  fatG: 15,
  consumedAt: "2026-08-15T12:00:00Z",
};

let alice: Actor;

beforeAll(async () => {
  alice = await registerActor();
}, 60_000);

afterAll(async () => {
  await closeDatabase();
  await closeTestDb();
});

describe("auth", () => {
  it("registers and returns a token plus the user, never the password hash", async () => {
    const actor = await registerActor();
    const me = await as(actor).get("/auth/me");

    expect(me.status).toBe(200);
    expect(me.body.email).toBe(actor.email);
    expect(me.body).not.toHaveProperty("passwordHash");
    expect(me.body).not.toHaveProperty("password");
  });

  it("lower-cases the email so sign-in is case-insensitive", async () => {
    counter += 1;
    const email = `Mixed.Case-${counter}-${Date.now()}@Example.COM`;

    const registered = await request(app)
      .post(`${API_PREFIX}/auth/register`)
      .send({ name: "Case Test", email, password: "correct horse battery" });

    expect(registered.status).toBe(201);
    expect(registered.body.user.email).toBe(email.toLowerCase());

    const login = await request(app)
      .post(`${API_PREFIX}/auth/login`)
      .send({ email: email.toUpperCase(), password: "correct horse battery" });

    expect(login.status).toBe(200);
  });

  it("rejects a duplicate registration with a specific code", async () => {
    const response = await request(app)
      .post(`${API_PREFIX}/auth/register`)
      .send({ name: "Duplicate", email: alice.email, password: "correct horse battery" });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("EMAIL_ALREADY_REGISTERED");
  });

  it("gives the same answer for a wrong password and an unknown account", async () => {
    // Distinguishing the two would turn the login form into an
    // account-enumeration oracle.
    const wrongPassword = await request(app)
      .post(`${API_PREFIX}/auth/login`)
      .send({ email: alice.email, password: "not the password" });

    const unknownAccount = await request(app)
      .post(`${API_PREFIX}/auth/login`)
      .send({ email: "definitely-not-registered@example.com", password: "not the password" });

    expect(wrongPassword.status).toBe(401);
    expect(unknownAccount.status).toBe(401);
    expect(wrongPassword.body.error.message).toBe(unknownAccount.body.error.message);
  });

  it("rejects a request with no token", async () => {
    const response = await request(app).get(`${API_PREFIX}/food-entries`);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
  });

  it("rejects a token signed with the wrong secret", async () => {
    const forged =
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9." +
      "eyJ1c2VySWQiOiIwMDAwMDAwMC0wMDAwLTAwMDAtMDAwMC0wMDAwMDAwMDAwMDAifQ." +
      "not-a-valid-signature";

    const response = await request(app)
      .get(`${API_PREFIX}/food-entries`)
      .set("Authorization", `Bearer ${forged}`);

    expect(response.status).toBe(401);
  });
});

describe("food entries", () => {
  it("creates an entry and returns it with server-owned fields", async () => {
    const response = await as(alice).post("/food-entries").send(validEntry);

    expect(response.status).toBe(201);
    expect(response.body.foodName).toBe("Test meal");
    // Provenance is decided by the server, not the request.
    expect(response.body.source).toBe("MANUAL");
    expect(response.body.aiConfidence).toBeNull();
  });

  it("ignores nothing — it rejects fields a client must not set", async () => {
    // The old implementation spread req.body into the insert, so a client could
    // set source, aiConfidence, or another user's id on its own entry.
    for (const forged of [
      { source: "AI_IMAGE" },
      { aiConfidence: 0.99 },
      { userId: "00000000-0000-0000-0000-000000000000" },
      { id: "00000000-0000-0000-0000-000000000000" },
    ]) {
      const response = await as(alice)
        .post("/food-entries")
        .send({ ...validEntry, ...forged });

      expect(response.status).toBe(422);
      expect(response.body.error.code).toBe("VALIDATION_ERROR");
    }
  });

  it("returns per-field details a form can bind to", async () => {
    const response = await as(alice)
      .post("/food-entries")
      .send({ ...validEntry, calories: -5, quantity: 0 });

    expect(response.status).toBe(422);
    const fields = response.body.error.details.map((d: { field: string }) => d.field);
    expect(fields).toContain("calories");
    expect(fields).toContain("quantity");
  });

  it("rejects an absurd calorie value before it reaches the database", async () => {
    const response = await as(alice)
      .post("/food-entries")
      .send({ ...validEntry, calories: 99999 });

    expect(response.status).toBe(422);
  });

  it("rejects an unknown micronutrient key rather than dropping it", async () => {
    const response = await as(alice)
      .post("/food-entries")
      .send({ ...validEntry, micronutrients: { sodum_mg: 100 } });

    expect(response.status).toBe(422);
    expect(JSON.stringify(response.body)).toContain("sodum_mg");
  });

  it("paginates with a correct total over the same filter", async () => {
    const actor = await registerActor();

    for (let i = 0; i < 5; i += 1) {
      await as(actor)
        .post("/food-entries")
        .send({ ...validEntry, foodName: `Meal ${i}`, consumedAt: `2026-08-1${i}T12:00:00Z` });
    }

    const page = await as(actor).get("/food-entries?page=1&pageSize=2");

    expect(page.status).toBe(200);
    expect(page.body.items).toHaveLength(2);
    expect(page.body.total).toBe(5);
    expect(page.body.totalPages).toBe(3);
    expect(page.body.page).toBe(1);
    expect(page.body.pageSize).toBe(2);
  });

  it("returns one empty page rather than zero pages when there is no data", async () => {
    const actor = await registerActor();
    const page = await as(actor).get("/food-entries");

    expect(page.body.items).toEqual([]);
    expect(page.body.total).toBe(0);
    expect(page.body.totalPages).toBe(1);
  });

  it("rejects non-numeric pagination instead of silently producing NaN", async () => {
    // parseInt("abc") produced NaN, which flowed into the skip calculation and
    // returned nonsense rather than an error.
    const response = await as(alice).get("/food-entries?page=abc");

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects a page size beyond the maximum", async () => {
    const response = await as(alice).get("/food-entries?pageSize=500");
    expect(response.status).toBe(422);
  });

  it("rejects an inverted date range", async () => {
    const response = await as(alice).get("/food-entries?from=2026-08-20&to=2026-08-01");
    expect(response.status).toBe(422);
  });

  it("filters by date range and meal type", async () => {
    const actor = await registerActor();

    await as(actor)
      .post("/food-entries")
      .send({ ...validEntry, mealType: "BREAKFAST", consumedAt: "2026-08-10T08:00:00Z" });
    await as(actor)
      .post("/food-entries")
      .send({ ...validEntry, mealType: "DINNER", consumedAt: "2026-08-20T20:00:00Z" });

    const byMeal = await as(actor).get("/food-entries?mealType=BREAKFAST");
    expect(byMeal.body.total).toBe(1);

    const byRange = await as(actor).get(
      "/food-entries?from=2026-08-15T00:00:00Z&to=2026-08-25T00:00:00Z",
    );
    expect(byRange.body.total).toBe(1);
    expect(byRange.body.items[0].mealType).toBe("DINNER");
  });

  it("applies a partial update without blanking untouched fields", async () => {
    const created = await as(alice).post("/food-entries").send(validEntry);
    const patched = await as(alice)
      .patch(`/food-entries/${created.body.id}`)
      .send({ calories: 600 });

    expect(patched.status).toBe(200);
    expect(patched.body.calories).toBe(600);
    expect(patched.body.foodName).toBe(validEntry.foodName);
    expect(patched.body.proteinG).toBe(validEntry.proteinG);
  });

  it("rejects an empty update", async () => {
    const created = await as(alice).post("/food-entries").send(validEntry);
    const response = await as(alice).patch(`/food-entries/${created.body.id}`).send({});

    expect(response.status).toBe(422);
  });

  it("deletes with 204 and then reports 404", async () => {
    const created = await as(alice).post("/food-entries").send(validEntry);

    expect((await as(alice).delete(`/food-entries/${created.body.id}`)).status).toBe(204);
    expect((await as(alice).get(`/food-entries/${created.body.id}`)).status).toBe(404);
  });

  it("rejects a malformed id with a validation error, not a database error", async () => {
    const response = await as(alice).get("/food-entries/not-a-uuid");

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("goals", () => {
  it("creates a goal and resolves the one active on a date", async () => {
    const actor = await registerActor();

    await as(actor)
      .post("/goals")
      .send({ dailyCalories: 2400, proteinG: 150, startDate: "2026-01-01", endDate: "2026-06-30" });
    await as(actor)
      .post("/goals")
      .send({ dailyCalories: 2600, proteinG: 160, startDate: "2026-07-01" });

    const march = await as(actor).get("/goals/active?date=2026-03-15");
    const august = await as(actor).get("/goals/active?date=2026-08-15");

    expect(march.body.dailyCalories).toBe(2400);
    expect(august.body.dailyCalories).toBe(2600);
  });

  it("rejects an overlapping goal with a specific code", async () => {
    const actor = await registerActor();

    await as(actor).post("/goals").send({ dailyCalories: 2400, startDate: "2026-01-01" });
    const overlapping = await as(actor)
      .post("/goals")
      .send({ dailyCalories: 2600, startDate: "2026-06-01" });

    expect(overlapping.status).toBe(409);
    expect(overlapping.body.error.code).toBe("GOAL_OVERLAP");
  });

  it("reports GOAL_NOT_SET when no goal covers the date", async () => {
    const actor = await registerActor();
    const response = await as(actor).get("/goals/active?date=2026-08-15");

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("GOAL_NOT_SET");
  });

  it("paginates the goal history", async () => {
    const actor = await registerActor();
    await as(actor)
      .post("/goals")
      .send({ dailyCalories: 2400, startDate: "2026-01-01", endDate: "2026-03-31" });
    await as(actor).post("/goals").send({ dailyCalories: 2500, startDate: "2026-04-01" });

    const page = await as(actor).get("/goals?page=1&pageSize=1");

    expect(page.body.items).toHaveLength(1);
    expect(page.body.total).toBe(2);
  });

  it("rejects an end date before the start date", async () => {
    const response = await as(alice)
      .post("/goals")
      .send({ dailyCalories: 2400, startDate: "2026-06-01", endDate: "2026-05-01" });

    expect(response.status).toBe(422);
  });

  it("rejects an edit that would make two goals overlap", async () => {
    // Creating an overlap was covered; editing one *into* an overlap was not,
    // and it is the likelier mistake — the user is extending a goal they can
    // see, not adding one they forgot about.
    const actor = await registerActor();

    await as(actor)
      .post("/goals")
      .send({ dailyCalories: 2400, startDate: "2026-01-01", endDate: "2026-03-31" });
    const second = await as(actor)
      .post("/goals")
      .send({ dailyCalories: 2600, startDate: "2026-04-01", endDate: "2026-06-30" });

    // Pull the second goal's start back over the first goal's range.
    const response = await as(actor)
      .patch(`/goals/${second.body.id}`)
      .send({ startDate: "2026-02-01" });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("GOAL_OVERLAP");

    // And the edit did not partially apply — the constraint is in the database,
    // so a rejected update leaves the row exactly as it was.
    const unchanged = await as(actor).get("/goals/active?date=2026-05-01");
    expect(unchanged.body.startDate).toBe("2026-04-01");
  });

  it("updates a goal in place when the new range is clear", async () => {
    const actor = await registerActor();
    const created = await as(actor)
      .post("/goals")
      .send({ dailyCalories: 2400, startDate: "2026-01-01" });

    const response = await as(actor)
      .patch(`/goals/${created.body.id}`)
      .send({ dailyCalories: 2700 });

    expect(response.status).toBe(200);
    expect(response.body.dailyCalories).toBe(2700);
    // Untouched fields survive a partial update rather than reverting to a
    // default — the difference between PATCH and PUT, asserted.
    expect(response.body.startDate).toBe("2026-01-01");
  });
});

/**
 * The security suite. Every verb, both resources, asserting 404 rather than 403
 * — a 403 would confirm the record exists and leak the id space.
 */
describe("cross-user isolation", () => {
  it("hides another user's entry behind a 404 for every verb", async () => {
    const owner = await registerActor();
    const intruder = await registerActor();

    const created = await as(owner).post("/food-entries").send(validEntry);
    const id = created.body.id;

    const read = await as(intruder).get(`/food-entries/${id}`);
    const update = await as(intruder).patch(`/food-entries/${id}`).send({ calories: 1 });
    const remove = await as(intruder).delete(`/food-entries/${id}`);

    expect(read.status).toBe(404);
    expect(update.status).toBe(404);
    expect(remove.status).toBe(404);
    expect(read.body.error.code).toBe("ENTRY_NOT_FOUND");

    // And the owner's data is untouched by the attempts.
    const stillThere = await as(owner).get(`/food-entries/${id}`);
    expect(stillThere.status).toBe(200);
    expect(stillThere.body.calories).toBe(validEntry.calories);
  });

  it("hides another user's goal behind a 404 for every verb", async () => {
    const owner = await registerActor();
    const intruder = await registerActor();

    const created = await as(owner)
      .post("/goals")
      .send({ dailyCalories: 2400, startDate: "2026-01-01" });
    const id = created.body.id;

    expect((await as(intruder).patch(`/goals/${id}`).send({ dailyCalories: 1 })).status).toBe(404);
    expect((await as(intruder).delete(`/goals/${id}`)).status).toBe(404);

    const stillThere = await as(owner).get("/goals/active?date=2026-06-01");
    expect(stillThere.body.dailyCalories).toBe(2400);
  });

  it("never lets one user's list include another's rows", async () => {
    const owner = await registerActor();
    const intruder = await registerActor();

    await as(owner).post("/food-entries").send(validEntry);

    const list = await as(intruder).get("/food-entries");
    expect(list.body.total).toBe(0);
  });

  it("ignores a forged user id in the request body", async () => {
    const owner = await registerActor();
    const intruder = await registerActor();

    // Rejected outright by the strict schema, so it cannot even be attempted.
    const response = await as(intruder)
      .post("/food-entries")
      .send({ ...validEntry, userId: owner.userId });

    expect(response.status).toBe(422);

    const ownerList = await as(owner).get("/food-entries");
    expect(ownerList.body.total).toBe(0);
  });
});

// Extraction now works and is covered in full by `ai.test.ts`. What remains
// here is chat, which is still being rebuilt in Phase 6.
describe("chat history pagination", () => {
  // Named for the migration window when the AI endpoints returned 503 and this
  // was the one that still worked. The migration ended in Phase 6; the test is
  // kept because paginating an empty collection is a real edge — `totalPages`
  // must be 1, not 0, or the client renders "page 1 of 0".
  it("serves an empty first page rather than reporting zero pages", async () => {
    const response = await as(alice).get("/ai/chat/history");

    expect(response.status).toBe(200);
    expect(response.body.items).toEqual([]);
    expect(response.body.totalPages).toBe(1);
    expect(response.body.total).toBe(0);
  });
});
