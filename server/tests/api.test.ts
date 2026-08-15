import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { API_PREFIX, createApp } from "../src/app.js";
import { closeDatabase } from "../src/db/client.js";

const app = createApp();

afterAll(async () => {
  await closeDatabase();
});

describe("GET /health", () => {
  it("returns 200 even when the database is unreachable", async () => {
    const response = await request(app).get(`${API_PREFIX}/health`);

    // 200-always is deliberate: a 503 here would be indistinguishable from the
    // API being down, and the UI needs to tell those apart.
    expect(response.status).toBe(200);
    expect(response.body.status).toBe("degraded");
    expect(response.body.database).toBe("error");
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
