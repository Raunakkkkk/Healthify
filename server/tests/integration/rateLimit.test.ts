import request from "supertest";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { closeDatabase } from "../../src/db/client.js";
import { closeTestDb } from "./helpers.js";

/**
 * The login rate limiter, which had never once run.
 *
 * `skip: () => isTest` disables it in every suite — deliberately, because the
 * integration tests register a fresh user per test to prove isolation and would
 * otherwise trip it. A comment in `routes/auth.ts` claimed the limiter was
 * "covered by a dedicated test that enables it explicitly". No such test
 * existed. This is it.
 *
 * That matters more than a coverage percentage: the limiter is the only thing
 * standing between the login endpoint and unlimited password guessing, and an
 * untested security control is an assumption, not a control.
 *
 * The application is loaded with `isTest` forced false so the real limiter runs
 * — the same middleware, the same window, the same threshold, only the skip
 * removed.
 *
 * It lives with the integration tests because it needs a real database. Under
 * the unit config `DATABASE_URL` points at a closed port, so a login attempt
 * fails to connect and answers 500 — which would make the interesting
 * assertion, that the first twenty attempts are *answered* and only the rest
 * refused, impossible to state.
 */

const LIMIT = 20;

async function loadAppWithLimiterEnabled() {
  vi.resetModules();

  // Partial: `config/logger.ts` reads other exports from this module at import
  // time, so replacing the whole map breaks the logger before the app loads.
  vi.doMock("../../src/config/env.js", async (importOriginal) => {
    const actual = await importOriginal<typeof import("../../src/config/env.js")>();
    return { ...actual, isTest: false };
  });

  const { API_PREFIX, createApp } = await import("../../src/app.js");
  return { app: createApp(), API_PREFIX };
}

afterEach(() => {
  vi.resetModules();
  vi.doUnmock("../../src/config/env.js");
});

afterAll(async () => {
  await closeDatabase();
  await closeTestDb();
});

describe("auth rate limiting", () => {
  it("refuses further attempts once the window's budget is spent", async () => {
    const { app, API_PREFIX } = await loadAppWithLimiterEnabled();

    const attempt = () =>
      request(app)
        .post(`${API_PREFIX}/auth/login`)
        // An account that does not exist, so nothing is created and the run is
        // repeatable — the lookup misses and the answer is the same 401 a wrong
        // password gives, which is what makes credential probing useless.
        .send({ email: "guesser@example.com", password: "not-the-password" });

    const statuses: number[] = [];
    for (let index = 0; index < LIMIT + 3; index += 1) {
      statuses.push((await attempt()).status);
    }

    // The first `LIMIT` are answered normally — a wrong password is a 401, not
    // a rejection — and everything after is refused.
    expect(statuses.slice(0, LIMIT).every((status) => status === 401)).toBe(true);
    expect(statuses.slice(LIMIT).every((status) => status === 429)).toBe(true);
  }, 30_000);

  it("refuses with the application's error envelope, not the library's default", async () => {
    const { app, API_PREFIX } = await loadAppWithLimiterEnabled();

    let last = await request(app)
      .post(`${API_PREFIX}/auth/login`)
      .send({ email: "guesser2@example.com", password: "wrong" });

    for (let index = 0; index < LIMIT && last.status !== 429; index += 1) {
      last = await request(app)
        .post(`${API_PREFIX}/auth/login`)
        .send({ email: "guesser2@example.com", password: "wrong" });
    }

    expect(last.status).toBe(429);
    // `express-rate-limit` sends its own plain-text body by default. A client
    // branching on `error.code` would find nothing to branch on.
    expect(last.body).toEqual({
      error: {
        code: "RATE_LIMITED",
        message: expect.stringContaining("Too many attempts"),
        details: null,
      },
    });
  }, 30_000);

  it("counts registration against the same budget as login", async () => {
    // Registration is limited too, so the same limiter also slows bulk account
    // creation rather than only password guessing.
    const { app, API_PREFIX } = await loadAppWithLimiterEnabled();

    let last = { status: 0 } as { status: number };
    for (let index = 0; index < LIMIT + 2; index += 1) {
      last = await request(app)
        .post(`${API_PREFIX}/auth/register`)
        .send({ name: "Bulk", email: `bulk-${index}@example.com`, password: "correct horse" });
    }

    expect(last.status).toBe(429);
  }, 30_000);
});
