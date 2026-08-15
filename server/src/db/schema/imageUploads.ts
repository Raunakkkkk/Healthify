import { sql } from "drizzle-orm";
import { check, index, jsonb, numeric, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./users.js";

/**
 * A photo submitted for nutrition extraction.
 *
 * `cloudinary_public_id` is stored alongside the URL because deleting an image
 * requires the public id, not the URL. The previous schema kept only the URL,
 * which meant every uploaded image stayed in remote storage forever with no
 * way to reclaim it.
 *
 * Nullable, because Cloudinary is optional: with no credentials configured the
 * extraction still runs and the row records the result without a stored image.
 */
export const imageUploads = pgTable(
  "image_uploads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),

    url: text("url"),
    cloudinaryPublicId: text("cloudinary_public_id"),

    /** The provider's raw structured output, kept for debugging and auditing. */
    extraction: jsonb("extraction").notNull().default({}),
    confidence: numeric("confidence", { precision: 3, scale: 2, mode: "number" }),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("ix_image_uploads_user_created").on(table.userId, table.createdAt.desc()),
    check(
      "image_uploads_confidence_range",
      sql`${table.confidence} IS NULL OR (${table.confidence} >= 0 AND ${table.confidence} <= 1)`,
    ),
  ],
);

export type ImageUploadRow = typeof imageUploads.$inferSelect;
export type NewImageUploadRow = typeof imageUploads.$inferInsert;
