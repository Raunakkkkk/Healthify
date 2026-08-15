import { fileURLToPath } from "node:url";
import { config as loadDotenv } from "dotenv";
import { defineConfig } from "vitest/config";

/**
 * Both suites, measured together.
 *
 * Coverage from either suite alone is misleading in opposite directions. The
 * unit config points `DATABASE_URL` at a closed port on purpose, so everything
 * behind a query looks dead; the integration config has a real database, so
 * every branch that only fires *without* one — the degraded health probe, the
 * unconfigured-Cloudinary path — looks dead instead. Reading one number and
 * calling it "coverage" is how a gap gets closed on paper.
 *
 * This config runs both against one report. It needs a database, so it is not
 * part of `npm test`; `npm run coverage` is the entry point.
 */

loadDotenv({ path: fileURLToPath(new URL("../.env", import.meta.url)) });

const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;

if (databaseUrl === undefined || databaseUrl === "") {
  throw new Error(
    "Coverage runs the integration suite, which needs a database.\n" +
      "  docker compose up -d db && npm run db:migrate\n" +
      "Then set DATABASE_URL (or TEST_DATABASE_URL) in .env.",
  );
}

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    env: {
      NODE_ENV: "test",
      DATABASE_URL: databaseUrl,
      JWT_SECRET: "coverage-run-secret-that-is-long-enough",
      LOG_LEVEL: "silent",
      AI_PROVIDER: "mock",
    },
    fileParallelism: false,
    // The API suites commit rather than roll back, so the users they register
    // survive the run. This removes them.
    globalSetup: ["./tests/integration/teardown.ts"],
    coverage: {
      enabled: true,
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: [
        // Entry points and scripts: a few lines of wiring each, exercised by
        // running the application rather than by a test that would only assert
        // that `app.listen` was called.
        "src/index.ts",
        "src/db/migrate.ts",
        "src/db/seed.ts",
        "src/db/seed-data.ts",
        // Table definitions. Their constraints *are* tested — by 30 integration
        // tests that assert each violated constraint by name — but the coverage
        // tool sees only unexecuted declarations.
        "src/db/schema/**",
        // Type-only modules compile to nothing.
        "src/**/types.ts",
      ],
      reporter: ["text", "html"],
      reportsDirectory: "./coverage",
    },
  },
});
