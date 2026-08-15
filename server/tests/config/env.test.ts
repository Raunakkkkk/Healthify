import { describe, expect, it } from "vitest";
import { parseEnv } from "../../src/config/env.js";

const minimal = {
  DATABASE_URL: "postgresql://u:p@localhost:5432/healthify",
  JWT_SECRET: "a-secret-that-is-definitely-long-enough-ok",
};

describe("parseEnv", () => {
  it("applies documented defaults when optional variables are absent", () => {
    const env = parseEnv({ ...minimal });

    expect(env.NODE_ENV).toBe("development");
    expect(env.PORT).toBe(8000);
    expect(env.AI_PROVIDER).toBe("mock");
    expect(env.APP_TIMEZONE).toBe("Asia/Kolkata");
  });

  it("trusts no proxy unless told to", () => {
    // Security-relevant, so pinned. Trusting a proxy that is not there lets any
    // client set `X-Forwarded-For` and hand itself a fresh rate-limit budget on
    // every request, which removes the login limiter entirely.
    expect(parseEnv({ ...minimal }).TRUST_PROXY).toBe(0);
  });

  it("accepts a proxy count when a deployment has one", () => {
    expect(parseEnv({ ...minimal, TRUST_PROXY: "1" }).TRUST_PROXY).toBe(1);
  });

  it("rejects a proxy count that is not a number, rather than trusting everything", () => {
    // `app.set("trust proxy", true)` trusts the whole chain. Coercing a typo
    // into a truthy value would silently do exactly that.
    expect(() => parseEnv({ ...minimal, TRUST_PROXY: "yes" })).toThrow(/TRUST_PROXY/);
  });

  it("refuses to start without a database url", () => {
    expect(() => parseEnv({ JWT_SECRET: minimal.JWT_SECRET })).toThrow(/DATABASE_URL/);
  });

  it("rejects a JWT secret short enough to brute-force", () => {
    expect(() => parseEnv({ ...minimal, JWT_SECRET: "short" })).toThrow(/at least 32 characters/);
  });

  it("rejects AI_PROVIDER=gemini without an API key, and names the way out", () => {
    expect(() => parseEnv({ ...minimal, AI_PROVIDER: "gemini" })).toThrow(/AI_PROVIDER=mock/);
  });

  it("accepts AI_PROVIDER=gemini once a key is present", () => {
    const env = parseEnv({ ...minimal, AI_PROVIDER: "gemini", GEMINI_API_KEY: "key" });
    expect(env.AI_PROVIDER).toBe("gemini");
  });

  it("rejects the placeholder JWT secret in production only", () => {
    const placeholder = "change-me-to-a-long-random-string";

    expect(() => parseEnv({ ...minimal, JWT_SECRET: placeholder, NODE_ENV: "production" })).toThrow(
      /placeholder/,
    );
    expect(() => parseEnv({ ...minimal, JWT_SECRET: placeholder })).not.toThrow();
  });

  it("rejects an invalid IANA timezone", () => {
    expect(() => parseEnv({ ...minimal, APP_TIMEZONE: "Mars/Olympus_Mons" })).toThrow(
      /not a valid IANA time zone/,
    );
  });

  it("rejects a non-numeric port instead of coercing it to NaN", () => {
    expect(() => parseEnv({ ...minimal, PORT: "abc" })).toThrow();
  });

  it("reports every problem at once, not just the first", () => {
    let message = "";
    try {
      parseEnv({ JWT_SECRET: "short" });
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain("DATABASE_URL");
    expect(message).toContain("JWT_SECRET");
  });
});
