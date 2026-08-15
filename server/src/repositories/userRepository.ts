import { eq } from "drizzle-orm";
import { getDb } from "../db/client.js";
import { users, type UserRow } from "../db/schema/index.js";
import type { Executor, UserId } from "./types.js";

/**
 * Users are the one table not scoped by a user id — this is where identity is
 * established rather than applied.
 */

export async function findUserByEmail(
  email: string,
  db: Executor = getDb(),
): Promise<UserRow | undefined> {
  // Callers must pass an already-lower-cased address; the schema enforces it on
  // the way in and a check constraint enforces it in storage, so no `lower()`
  // wrapper is needed here and the unique index is used directly.
  const [row] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  return row;
}

export async function findUserById(
  id: UserId,
  db: Executor = getDb(),
): Promise<UserRow | undefined> {
  const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return row;
}

export async function insertUser(
  input: { name: string; email: string; passwordHash: string },
  db: Executor = getDb(),
): Promise<UserRow> {
  const [row] = await db.insert(users).values(input).returning();
  if (row === undefined) throw new Error("Insert returned no user row.");
  return row;
}
