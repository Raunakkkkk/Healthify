import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // Integration tests need a live Postgres and have their own config, so they
    // must not run here — `npm test` has to work on a clean clone.
    exclude: ["tests/integration/**"],
    /**
     * `config/env.ts` parses the environment at import time and refuses to start
     * without these, which is the behaviour we want in production. Supplying
     * them here keeps that strictness while letting tests run with no `.env`.
     *
     * The database host is deliberately a closed port: tests that exercise the
     * health endpoint should observe a fast connection refusal, not a timeout.
     */
    env: {
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://test:test@127.0.0.1:1/test?sslmode=disable",
      JWT_SECRET: "test-secret-that-is-long-enough-to-pass-validation",
      LOG_LEVEL: "silent",
      AI_PROVIDER: "mock",
    },
  },
});
