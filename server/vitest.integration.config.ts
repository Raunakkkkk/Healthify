import { fileURLToPath } from "node:url";
import { config as loadDotenv } from "dotenv";
import { defineConfig } from "vitest/config";

// Integration tests need real credentials, so load the repo-root .env the same
// way the application does.
loadDotenv({ path: fileURLToPath(new URL("../.env", import.meta.url)) });

const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;

if (databaseUrl === undefined || databaseUrl === "") {
  throw new Error(
    "Integration tests need a database.\n" +
      "  docker compose up -d db && npm run db:migrate\n" +
      "Then set DATABASE_URL (or TEST_DATABASE_URL) in .env.",
  );
}

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    env: {
      NODE_ENV: "test",
      DATABASE_URL: databaseUrl,
      JWT_SECRET: "integration-test-secret-that-is-long-enough",
      LOG_LEVEL: "silent",
      AI_PROVIDER: "mock",
    },
    // These tests share one database. Each rolls back, so they do not see each
    // other's rows, but running files serially keeps failures easy to read and
    // avoids contention on the same tables.
    fileParallelism: false,
    // The API suites commit rather than roll back, so the users they register
    // survive the run. This removes them.
    globalSetup: ["./tests/integration/teardown.ts"],
  },
});
