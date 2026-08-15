import { pgEnum } from "drizzle-orm/pg-core";
import { CHAT_ROLES, ENTRY_SOURCES, MEAL_TYPES } from "@healthify/shared";

/**
 * Native Postgres enums, generated from the shared constants so the database
 * and the application can never disagree about the allowed values.
 */
export const mealTypeEnum = pgEnum("meal_type", MEAL_TYPES);
export const entrySourceEnum = pgEnum("entry_source", ENTRY_SOURCES);
export const chatRoleEnum = pgEnum("chat_role", CHAT_ROLES);
