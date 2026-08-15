import postgres from "postgres";
import { buildPostgresOptions } from "../../src/config/database-url.js";

/**
 * Deletes the accounts the integration suite created.
 *
 * Most tests here run inside a transaction that is rolled back, but the API
 * suites deliberately commit: each request takes its own connection from the
 * pool and cannot see an uncommitted outer transaction, so isolation comes from
 * every test registering its own user instead. That works, and it leaves those
 * users behind.
 *
 * Without this, a suite that runs a few dozen times against a development
 * database accumulates thousands of rows. It is harmless to correctness — every
 * query is scoped by user id — but it makes the database useless for a demo and
 * hides real data among the noise.
 *
 * The pattern is precise rather than broad: test accounts are all `@example.com`
 * (a reserved domain that cannot be a real address), and the seeded demo user is
 * `@healthify.app`. Entries, goals, images and messages go with them by cascade.
 */
export function setup(): void {
  // Nothing to arrange — migrations are the developer's job, and a suite that
  // silently created schema would hide a broken setup. This file exists for its
  // `teardown`, which Vitest only calls on a `globalSetup` module.
}

export async function teardown(): Promise<void> {
  const connectionString = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  if (connectionString === undefined || connectionString === "") return;

  const options = buildPostgresOptions(connectionString);
  const sql = postgres(options.url, { ssl: options.ssl, prepare: options.prepare, max: 1 });

  try {
    const deleted = await sql`DELETE FROM users WHERE email LIKE '%@example.com' RETURNING id`;
    if (deleted.length > 0) {
      console.log(`\n  cleaned up ${deleted.length} test account(s)`);
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}
