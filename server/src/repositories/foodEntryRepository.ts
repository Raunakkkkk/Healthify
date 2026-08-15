import { and, asc, desc, eq, gte, ilike, lte, sql, type SQL } from "drizzle-orm";
import type { FoodEntryQuery } from "@healthify/shared";
import { getDb } from "../db/client.js";
import { foodEntries, type FoodEntryRow } from "../db/schema/index.js";
import type { Executor, UserId } from "./types.js";

/**
 * Data access for food entries.
 *
 * Every function takes `UserId` as its first parameter, and the branded type
 * means it cannot be omitted or satisfied with an arbitrary string. The scoping
 * predicate is built in one place (`ownedBy`) and applied to every query,
 * including counts and updates — the previous implementation relied on each
 * call site remembering to add `userId` to its filter.
 */

function ownedBy(userId: UserId): SQL {
  return eq(foodEntries.userId, userId);
}

function buildFilters(userId: UserId, query: Partial<FoodEntryQuery>): SQL {
  const conditions: SQL[] = [ownedBy(userId)];

  if (query.from !== undefined) conditions.push(gte(foodEntries.consumedAt, query.from));
  if (query.to !== undefined) conditions.push(lte(foodEntries.consumedAt, query.to));
  if (query.mealType !== undefined) conditions.push(eq(foodEntries.mealType, query.mealType));
  if (query.search !== undefined) {
    // ilike with escaped wildcards: a search for "100%" must not become a
    // pattern that matches everything.
    const escaped = query.search.replace(/[\\%_]/g, (char) => `\\${char}`);
    conditions.push(ilike(foodEntries.foodName, `%${escaped}%`));
  }

  return and(...conditions) as SQL;
}

/**
 * Sorting always ends with `id` as a tiebreak.
 *
 * Without it, two entries sharing a `consumedAt` have no defined relative order,
 * so paging can show the same row twice and skip another. The old
 * implementation sorted on `timestamp` alone.
 */
function buildOrderBy(sort: FoodEntryQuery["sort"]) {
  switch (sort) {
    case "consumedAt":
      return [asc(foodEntries.consumedAt), asc(foodEntries.id)];
    case "calories":
      return [asc(foodEntries.calories), asc(foodEntries.id)];
    case "-calories":
      return [desc(foodEntries.calories), desc(foodEntries.id)];
    case "-consumedAt":
    default:
      return [desc(foodEntries.consumedAt), desc(foodEntries.id)];
  }
}

export async function listEntries(
  userId: UserId,
  query: FoodEntryQuery,
  offset: number,
  db: Executor = getDb(),
): Promise<FoodEntryRow[]> {
  return db
    .select()
    .from(foodEntries)
    .where(buildFilters(userId, query))
    .orderBy(...buildOrderBy(query.sort))
    .limit(query.pageSize)
    .offset(offset);
}

export async function countEntries(
  userId: UserId,
  query: Partial<FoodEntryQuery>,
  db: Executor = getDb(),
): Promise<number> {
  // Counted over the same predicate as the page, so `total` can never describe
  // a different result set than the rows returned beside it.
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(foodEntries)
    .where(buildFilters(userId, query));

  return row?.count ?? 0;
}

export async function findEntryById(
  userId: UserId,
  id: string,
  db: Executor = getDb(),
): Promise<FoodEntryRow | undefined> {
  const [row] = await db
    .select()
    .from(foodEntries)
    .where(and(ownedBy(userId), eq(foodEntries.id, id)))
    .limit(1);

  return row;
}

/**
 * Every entry falling on one calendar day *in the given timezone*.
 *
 * The bounds are computed as instants so the index on `(user_id, consumed_at)`
 * is used, rather than wrapping the column in a timezone conversion which would
 * force a scan.
 */
export async function listEntriesForLocalDay(
  userId: UserId,
  date: string,
  timeZone: string,
  db: Executor = getDb(),
): Promise<FoodEntryRow[]> {
  return db
    .select()
    .from(foodEntries)
    .where(
      and(
        ownedBy(userId),
        sql`${foodEntries.consumedAt} >= (${date}::date)::timestamp AT TIME ZONE ${timeZone}`,
        sql`${foodEntries.consumedAt} <  ((${date}::date + 1))::timestamp AT TIME ZONE ${timeZone}`,
      ),
    )
    .orderBy(asc(foodEntries.consumedAt), asc(foodEntries.id));
}

export type InsertEntry = Omit<typeof foodEntries.$inferInsert, "userId">;

export async function insertEntry(
  userId: UserId,
  values: InsertEntry,
  db: Executor = getDb(),
): Promise<FoodEntryRow> {
  // userId is applied here, after the caller's values, so a stray `userId` in
  // the payload cannot override the authenticated one.
  const [row] = await db
    .insert(foodEntries)
    .values({ ...values, userId })
    .returning();

  if (row === undefined) throw new Error("Insert returned no food entry row.");
  return row;
}

export async function updateEntry(
  userId: UserId,
  id: string,
  values: Partial<InsertEntry>,
  db: Executor = getDb(),
): Promise<FoodEntryRow | undefined> {
  const [row] = await db
    .update(foodEntries)
    .set({ ...values, updatedAt: new Date() })
    .where(and(ownedBy(userId), eq(foodEntries.id, id)))
    .returning();

  // Undefined means "no row matched", which covers both "does not exist" and
  // "belongs to someone else". The service turns both into the same 404.
  return row;
}

export async function deleteEntry(
  userId: UserId,
  id: string,
  db: Executor = getDb(),
): Promise<boolean> {
  const rows = await db
    .delete(foodEntries)
    .where(and(ownedBy(userId), eq(foodEntries.id, id)))
    .returning({ id: foodEntries.id });

  return rows.length > 0;
}
