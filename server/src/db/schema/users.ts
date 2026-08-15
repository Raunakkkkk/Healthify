import { sql } from "drizzle-orm";
import { check, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),

    /**
     * Stored already lower-cased, normalised at the validation boundary.
     *
     * The alternative — `citext`, or a unique index on `lower(email)` — needs
     * an extension or forces every lookup to remember `lower(...)`, and one
     * query that forgets creates a silent duplicate-account bug. Normalising on
     * write makes a plain unique constraint sufficient and the invariant is
     * enforced below rather than trusted.
     */
    email: text("email").notNull().unique(),
    passwordHash: text("password_hash").notNull(),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("users_name_not_blank", sql`length(btrim(${table.name})) > 0`),
    // Belt and braces for the normalise-on-write rule above: if application
    // code ever inserts a mixed-case address, the insert fails loudly instead
    // of creating an account that can never be found by a lower-cased lookup.
    check("users_email_lowercase", sql`${table.email} = lower(${table.email})`),
    check("users_email_shape", sql`${table.email} LIKE '%_@_%.__%'`),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
