/**
 * Everything exported here is compiled into BOTH the API and the web client.
 *
 * Keep this package free of runtime dependencies beyond Zod, and free of any
 * Node- or browser-only API — anything added here has to work in both.
 */
export * from "./ai.js";
export * from "./auth.js";
export * from "./chat.js";
export * from "./entries.js";
export * from "./errors.js";
export * from "./goals.js";
export * from "./health.js";
export * from "./micronutrients.js";
export * from "./nutrition.js";
export * from "./pagination.js";
export * from "./reports.js";
// Must be the single source of `z`/`ZodError` for every workspace — see zod.ts.
export * from "./zod.js";
