import type { Request } from "express";
import { env } from "../config/env.js";
import { isValidTimeZone, zonedDateString } from "./timezone.js";

/**
 * The timezone a request should be interpreted in.
 *
 * Precedence: an explicit `tz` query parameter, then `APP_TIMEZONE`. It never
 * falls back to UTC — silently bucketing an Indian user's day at UTC midnight
 * is the exact defect this system is being rebuilt to remove, so a
 * misconfigured zone degrades to the configured default rather than to the one
 * that produces wrong answers.
 *
 * The value is re-validated here even though the schema checks it, because this
 * is also reached by routes whose schema has no `tz` field.
 */
export function resolveTimeZone(req: Request): string {
  const supplied = req.query.tz;

  if (typeof supplied === "string" && supplied !== "" && isValidTimeZone(supplied)) {
    return supplied;
  }

  return env.APP_TIMEZONE;
}

/** Today's calendar date in the given zone, as `YYYY-MM-DD`. */
export function todayIn(timeZone: string): string {
  return zonedDateString(new Date(), timeZone);
}
