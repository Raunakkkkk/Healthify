import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { chatRoleEnum } from "./enums.js";
import { users } from "./users.js";

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),

    role: chatRoleEnum("role").notNull(),
    content: text("content").notNull(),

    /** Tool calls and their results, so the UI can re-render action cards on reload. */
    metadata: jsonb("metadata").notNull().default({}),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // History is always read newest-first for one user, and it is paginated
    // (requirement D3), so the ordering has to come from the index.
    index("ix_chat_messages_user_created").on(table.userId, table.createdAt.desc()),
  ],
);

export type ChatMessageRow = typeof chatMessages.$inferSelect;
export type NewChatMessageRow = typeof chatMessages.$inferInsert;
