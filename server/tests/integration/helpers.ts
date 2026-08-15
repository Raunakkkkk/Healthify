import { TransactionRollbackError } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { buildPostgresOptions } from "../../src/config/database-url.js";

/**
 * Integration tests run against a real Postgres.
 *
 * No mocked ORM and no SQLite substitute: the things under test here are check
 * constraints, an EXCLUDE constraint and cascade behaviour, none of which exist
 * outside a real Postgres. Testing them against a fake would prove nothing.
 *
 * Every test runs inside a transaction that is always rolled back, so the suite
 * needs no dedicated database and cannot disturb seeded development data.
 */

const connectionString = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;

export const integrationDatabaseUrl = connectionString;

let sql: postgres.Sql | undefined;
let database: PostgresJsDatabase | undefined;

export function getTestDb(): PostgresJsDatabase {
  if (database === undefined) {
    if (connectionString === undefined) {
      throw new Error("TEST_DATABASE_URL or DATABASE_URL must be set for integration tests.");
    }
    const options = buildPostgresOptions(connectionString);
    sql = postgres(options.url, { ssl: options.ssl, prepare: options.prepare, max: 5 });
    database = drizzle(sql);
  }
  return database;
}

export async function closeTestDb(): Promise<void> {
  if (sql !== undefined) {
    await sql.end({ timeout: 5 });
    sql = undefined;
    database = undefined;
  }
}

export type Tx = Parameters<Parameters<PostgresJsDatabase["transaction"]>[0]>[0];

/**
 * Runs `body` in a transaction and rolls it back unconditionally.
 *
 * Drizzle signals a deliberate rollback by throwing `TransactionRollbackError`,
 * so that specific error is swallowed and anything else is re-thrown — a real
 * failure inside the test must not be mistaken for a clean rollback.
 */
export async function withRollback(body: (tx: Tx) => Promise<void>): Promise<void> {
  try {
    await getTestDb().transaction(async (tx) => {
      await body(tx);
      tx.rollback();
    });
  } catch (error) {
    if (!(error instanceof TransactionRollbackError)) throw error;
  }
}

/**
 * Postgres reports the violated constraint in a structured field, but Drizzle
 * wraps the driver error in its own — so the name lives on `cause`, not in the
 * top-level message. Walk the chain rather than string-matching the surface.
 */
function violatedConstraint(error: unknown): string | undefined {
  let current: unknown = error;

  for (let depth = 0; depth < 5 && current !== null && current !== undefined; depth += 1) {
    if (typeof current === "object") {
      const candidate = current as {
        constraint_name?: unknown;
        constraint?: unknown;
        cause?: unknown;
      };
      if (typeof candidate.constraint_name === "string") return candidate.constraint_name;
      if (typeof candidate.constraint === "string") return candidate.constraint;
      current = candidate.cause;
    } else {
      return undefined;
    }
  }

  return undefined;
}

/**
 * Asserts that `body` violates a specific database constraint.
 *
 * Matching the constraint by name rather than just "it threw" is the point: a
 * typo in the insert would also throw, and would otherwise make the test pass
 * for entirely the wrong reason.
 */
export async function expectConstraintViolation(
  constraintName: string,
  body: () => Promise<unknown>,
): Promise<void> {
  let caught: unknown;
  try {
    await body();
  } catch (error) {
    caught = error;
  }

  if (caught === undefined) {
    throw new Error(`Expected constraint "${constraintName}" to reject this, but it succeeded.`);
  }

  const actual = violatedConstraint(caught);
  if (actual !== constraintName) {
    const message = caught instanceof Error ? caught.message : String(caught);
    throw new Error(
      `Expected a violation of "${constraintName}" but got ` +
        `${actual === undefined ? "an error with no constraint name" : `"${actual}"`}:\n${message}`,
    );
  }
}

let userCounter = 0;

/** A unique, valid user payload — email must already be lower-case. */
export function makeUser(overrides: Partial<{ name: string; email: string }> = {}) {
  userCounter += 1;
  return {
    name: `Test User ${userCounter}`,
    email: `test-user-${userCounter}-${Date.now()}@example.com`,
    passwordHash: "$2a$10$abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQR",
    ...overrides,
  };
}
