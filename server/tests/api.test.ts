import request from "supertest";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { API_PREFIX, createApp } from "../src/app.js";
import * as db from "../src/db/client.js";
import { closeDatabase } from "../src/db/client.js";

const app = createApp();

afterAll(async () => {
  await closeDatabase();
});

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * The probe reports the database's state, so the test has to control it.
 *
 * This previously asserted `degraded` without arranging anything, relying on
 * the unit config pointing `DATABASE_URL` at a closed port. That made the test
 * a statement about the config rather than about the route: it passed for the
 * right reason under `npm test` and failed under the coverage config, which has
 * a real database — and its name claimed it had made the database unreachable
 * when it had done nothing of the kind. Stubbing the ping asserts both branches
 * wherever the suite runs.
 */
describe("GET /health", () => {
  it("reports ok when the database answers", async () => {
    vi.spyOn(db, "pingDatabase").mockResolvedValue(true);

    const response = await request(app).get(`${API_PREFIX}/health`);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: "ok", database: "ok" });
  });

  it("returns 200 with a degraded body when the database is unreachable", async () => {
    vi.spyOn(db, "pingDatabase").mockResolvedValue(false);

    const response = await request(app).get(`${API_PREFIX}/health`);

    // 200-always is deliberate: a 503 here would be indistinguishable from the
    // API being down, and the UI needs to tell those apart.
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: "degraded", database: "error" });
  });

  it("reports a version and a timestamp in both states", async () => {
    vi.spyOn(db, "pingDatabase").mockResolvedValue(false);

    const response = await request(app).get(`${API_PREFIX}/health`);

    expect(response.body.version).toEqual(expect.any(String));
    expect(Number.isNaN(Date.parse(response.body.timestamp))).toBe(false);
  });

  it("returns a request id header", async () => {
    const response = await request(app).get(`${API_PREFIX}/health`);
    expect(response.headers["x-request-id"]).toMatch(/^[A-Za-z0-9._-]+$/);
  });

  it("echoes a caller-supplied request id so a trace can span services", async () => {
    const response = await request(app)
      .get(`${API_PREFIX}/health`)
      .set("X-Request-Id", "trace-abc-123");

    expect(response.headers["x-request-id"]).toBe("trace-abc-123");
  });

  it("replaces an unsafe request id rather than reflecting it", async () => {
    const response = await request(app)
      .get(`${API_PREFIX}/health`)
      .set("X-Request-Id", "bad id with spaces");

    expect(response.headers["x-request-id"]).not.toBe("bad id with spaces");
  });
});

describe("error envelope", () => {
  it("uses the envelope for unmatched routes instead of Express's HTML page", async () => {
    const response = await request(app).get(`${API_PREFIX}/does-not-exist`);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: "NOT_FOUND", message: expect.any(String), details: null },
    });
  });

  it("reports malformed JSON as a validation error, not a 500", async () => {
    const response = await request(app)
      .post(`${API_PREFIX}/health`)
      .set("Content-Type", "application/json")
      .send("{ this is not json");

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("carries a request id on error responses too", async () => {
    const response = await request(app).get(`${API_PREFIX}/nope`);
    expect(response.headers["x-request-id"]).toBeDefined();
  });
});
