/**
 * The one Zod instance for the whole repository.
 *
 * Everything — the API, the web client, this package — must import `z` and
 * `ZodError` from here rather than from `"zod"` directly.
 *
 * Why this file exists: npm hoisted a different major of Zod to the workspace
 * root (drizzle-kit depends on `zod-validation-error`, which wants v4), so each
 * workspace ended up with its own nested copy of v3. A schema defined in this
 * package then threw a `ZodError` from *its* copy, while the API's error
 * middleware tested `instanceof ZodError` against a *different* copy. The check
 * silently returned false and every validation failure surfaced as a 500 with a
 * raw Zod dump in the message instead of a 422 with per-field details.
 *
 * Routing every import through one module removes the possibility. Tooling that
 * bundles its own Zod is unaffected — it never crosses this boundary.
 */
export { z, ZodError } from "zod";
export type { ZodIssue, ZodTypeAny, ZodSchema } from "zod";
