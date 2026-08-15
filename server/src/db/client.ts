import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { buildPostgresOptions } from "../config/database-url.js";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";

/**
 * The Postgres connection, created lazily.
 *
 * Lazy because importing this module must not open a socket: tests import the
 * app to exercise routes that never touch the database, and a connection
 * attempt at import time would make those tests depend on a running server.
 */

let sql: postgres.Sql | undefined;

export function getSql(): postgres.Sql {
  if (sql === undefined) {
    const options = buildPostgresOptions(env.DATABASE_URL);

    sql = postgres(options.url, {
      ssl: options.ssl,
      // False against a transaction-mode pooler, which cannot hold the
      // server-side state a prepared statement needs. See config/database-url.ts.
      prepare: options.prepare,
      max: 10,
      // Supabase closes idle connections; a stale one otherwise surfaces as a
      // random failure on the next request after a quiet period.
      idle_timeout: 20,
      connect_timeout: 10,
      onnotice: (notice) => logger.debug({ notice }, "postgres notice"),
    });

    logger.info(
      { ssl: options.ssl !== false, preparedStatements: options.prepare },
      "Postgres connection configured",
    );
  }

  return sql;
}

let database: ReturnType<typeof drizzle> | undefined;

export function getDb(): ReturnType<typeof drizzle> {
  database ??= drizzle(getSql());
  return database;
}

/**
 * Used by `/health`. Returns a boolean rather than throwing, because health is
 * a report — a failure here is information, not an exception.
 */
export async function pingDatabase(): Promise<boolean> {
  try {
    await getSql()`select 1`;
    return true;
  } catch (error) {
    logger.warn({ err: error }, "Database health check failed");
    return false;
  }
}

export async function closeDatabase(): Promise<void> {
  if (sql !== undefined) {
    await sql.end({ timeout: 5 });
    sql = undefined;
    database = undefined;
  }
}
