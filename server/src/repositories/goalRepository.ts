import { and, desc, eq, isNull, lte, or, sql } from "drizzle-orm";
import { getDb } from "../db/client.js";
import { healthGoals, type HealthGoalRow } from "../db/schema/index.js";
import type { Executor, UserId } from "./types.js";

export async function listGoals(
  userId: UserId,
  limit: number,
  offset: number,
  db: Executor = getDb(),
): Promise<HealthGoalRow[]> {
  return db
    .select()
    .from(healthGoals)
    .where(eq(healthGoals.userId, userId))
    .orderBy(desc(healthGoals.startDate), desc(healthGoals.id))
    .limit(limit)
    .offset(offset);
}

export async function countGoals(userId: UserId, db: Executor = getDb()): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(healthGoals)
    .where(eq(healthGoals.userId, userId));

  return row?.count ?? 0;
}

/**
 * The goal in force on a given calendar date, or undefined if none covers it.
 *
 * The database guarantees at most one goal covers any day (see the EXCLUDE
 * constraint), so this is a lookup rather than a choice between candidates.
 * `ORDER BY start_date DESC LIMIT 1` remains as a defensive tiebreak — if the
 * constraint were ever dropped, this still returns the most recent rather than
 * an arbitrary row.
 */
export async function findActiveGoal(
  userId: UserId,
  date: string,
  db: Executor = getDb(),
): Promise<HealthGoalRow | undefined> {
  const [row] = await db
    .select()
    .from(healthGoals)
    .where(
      and(
        eq(healthGoals.userId, userId),
        lte(healthGoals.startDate, date),
        or(isNull(healthGoals.endDate), sql`${healthGoals.endDate} >= ${date}`),
      ),
    )
    .orderBy(desc(healthGoals.startDate))
    .limit(1);

  return row;
}

/**
 * Every goal overlapping a date range, oldest first.
 *
 * Reports need this so each day can be measured against the target that was
 * actually in force on that day — the previous implementation picked one goal
 * for the whole range, which misreported every day before a mid-range change.
 */
export async function findGoalsOverlapping(
  userId: UserId,
  from: string,
  to: string,
  db: Executor = getDb(),
): Promise<HealthGoalRow[]> {
  return db
    .select()
    .from(healthGoals)
    .where(
      and(
        eq(healthGoals.userId, userId),
        lte(healthGoals.startDate, to),
        or(isNull(healthGoals.endDate), sql`${healthGoals.endDate} >= ${from}`),
      ),
    )
    .orderBy(healthGoals.startDate);
}

export async function findGoalById(
  userId: UserId,
  id: string,
  db: Executor = getDb(),
): Promise<HealthGoalRow | undefined> {
  const [row] = await db
    .select()
    .from(healthGoals)
    .where(and(eq(healthGoals.userId, userId), eq(healthGoals.id, id)))
    .limit(1);

  return row;
}

export type InsertGoal = Omit<typeof healthGoals.$inferInsert, "userId">;

export async function insertGoal(
  userId: UserId,
  values: InsertGoal,
  db: Executor = getDb(),
): Promise<HealthGoalRow> {
  const [row] = await db
    .insert(healthGoals)
    .values({ ...values, userId })
    .returning();

  if (row === undefined) throw new Error("Insert returned no goal row.");
  return row;
}

export async function updateGoal(
  userId: UserId,
  id: string,
  values: Partial<InsertGoal>,
  db: Executor = getDb(),
): Promise<HealthGoalRow | undefined> {
  const [row] = await db
    .update(healthGoals)
    .set({ ...values, updatedAt: new Date() })
    .where(and(eq(healthGoals.userId, userId), eq(healthGoals.id, id)))
    .returning();

  return row;
}

export async function deleteGoal(
  userId: UserId,
  id: string,
  db: Executor = getDb(),
): Promise<boolean> {
  const rows = await db
    .delete(healthGoals)
    .where(and(eq(healthGoals.userId, userId), eq(healthGoals.id, id)))
    .returning({ id: healthGoals.id });

  return rows.length > 0;
}
