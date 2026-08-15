import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { buildPostgresOptions, isTransactionPoolerUrl } from "../config/database-url.js";
import { migrationDatabaseUrl } from "../config/env.js";
import { logger } from "../config/logger.js";

/**
 * Applies pending migrations, then exits.
 *
 * Uses MIGRATION_DATABASE_URL rather than DATABASE_URL: migrations issue DDL,
 * and Supabase's transaction pooler cannot run it. Hitting the wrong pooler
 * produces an error that says nothing about pooling, so it is checked up front
 * and reported in terms of the fix.
 */
async function main(): Promise<void> {
  if (isTransactionPoolerUrl(migrationDatabaseUrl)) {
    throw new Error(
      "Migrations are pointed at Supabase's transaction pooler (port 6543), which cannot run DDL.\n" +
        "Set MIGRATION_DATABASE_URL to the session pooler connection string (port 5432).\n" +
        "Project Settings -> Database -> Connection string -> Session pooler.",
    );
  }

  const options = buildPostgresOptions(migrationDatabaseUrl);

  // max: 1 because migrations must run sequentially on one connection —
  // a pool would let two statements interleave and deadlock on the same lock.
  const sql = postgres(options.url, { ssl: options.ssl, max: 1, onnotice: () => {} });

  try {
    logger.info("Applying migrations");
    await migrate(drizzle(sql), {
      migrationsFolder: fileURLToPath(new URL("./migrations", import.meta.url)),
    });
    logger.info("Migrations up to date");
  } finally {
    await sql.end();
  }
}

main().catch((error: unknown) => {
  logger.error({ err: error }, "Migration failed");
  // The logger can be silenced by LOG_LEVEL; a failed migration must always
  // print something actionable.
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
