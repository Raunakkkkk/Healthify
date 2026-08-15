import { desc, eq, sql } from "drizzle-orm";
import type { ChatRole } from "@healthify/shared";
import { getDb } from "../db/client.js";
import { chatMessages, type ChatMessageRow } from "../db/schema/index.js";
import type { Executor, UserId } from "./types.js";

export async function listMessages(
  userId: UserId,
  limit: number,
  offset: number,
  db: Executor = getDb(),
): Promise<ChatMessageRow[]> {
  return db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.userId, userId))
    .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
    .limit(limit)
    .offset(offset);
}

export async function countMessages(userId: UserId, db: Executor = getDb()): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(chatMessages)
    .where(eq(chatMessages.userId, userId));

  return row?.count ?? 0;
}

export async function insertMessage(
  userId: UserId,
  values: { role: ChatRole; content: string; metadata?: unknown },
  db: Executor = getDb(),
): Promise<ChatMessageRow> {
  const [row] = await db
    .insert(chatMessages)
    .values({
      userId,
      role: values.role,
      content: values.content,
      metadata: values.metadata ?? {},
    })
    .returning();

  if (row === undefined) throw new Error("Insert returned no chat message row.");
  return row;
}
