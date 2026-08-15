import { defineConfig } from "drizzle-kit";
import { migrationDatabaseUrl } from "./src/config/env.js";
import { buildPostgresOptions } from "./src/config/database-url.js";

/**
 * drizzle-kit issues DDL, which a transaction-mode pooler cannot do — so this
 * deliberately reads MIGRATION_DATABASE_URL (the session pooler on 5432) rather
 * than the runtime DATABASE_URL. See config/database-url.ts.
 */
const connection = buildPostgresOptions(migrationDatabaseUrl);

export default defineConfig({
  schema: "./src/db/schema/index.ts",
  out: "./src/db/migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: connection.url,
    ssl: connection.ssl === "require" ? "require" : false,
  },
  strict: true,
  verbose: true,
});
