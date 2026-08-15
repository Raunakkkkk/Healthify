/**
 * The complete database schema.
 *
 * drizzle-kit diffs this against the migration history, so a table that is not
 * re-exported here is invisible to migration generation and will silently never
 * be created.
 */
export * from "./chatMessages.js";
export * from "./enums.js";
export * from "./foodEntries.js";
export * from "./healthGoals.js";
export * from "./imageUploads.js";
export * from "./users.js";
