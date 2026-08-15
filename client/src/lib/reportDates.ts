/**
 * Rendering calendar days that arrive from the reports API.
 *
 * The API returns days as bare `YYYY-MM-DD` strings, already bucketed in the
 * user's own timezone by `AT TIME ZONE`. Such a string denotes a calendar day
 * and nothing else — it has no time and no zone.
 *
 * The obvious way to render one is a trap:
 *
 *     new Date("2026-08-15").toLocaleDateString()   // "Aug 14" in New York
 *
 * `Date` parses a date-only ISO string as **UTC midnight**, then
 * `toLocaleDateString` converts that instant back into the browser's zone.
 * Anywhere west of UTC the result lands on the previous day, so every axis
 * label sat one day off the bar it belonged to — the same off-by-one-day fault
 * the server-side bucketing was rewritten to eliminate, reintroduced two layers
 * later.
 *
 * These helpers convert nothing. The string's three fields become the same
 * three fields of a local `Date`, so the label always names the day the server
 * meant.
 */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * `2026-08-15` → a `Date` at local midnight on that calendar day.
 *
 * Returns `null` for anything that is not a valid calendar date, so a caller
 * decides what to show rather than rendering "Invalid Date" into the UI.
 */
export function parseLocalDate(isoDate: string): Date | null {
  const match = ISO_DATE.exec(isoDate);
  if (match === null) return null;

  const [, year, month, day] = match as unknown as [string, string, string, string];
  const parsed = new Date(Number(year), Number(month) - 1, Number(day));

  // Rejects 2026-02-30, which the Date constructor would roll forward to
  // March 2 instead of refusing.
  if (parsed.getMonth() !== Number(month) - 1 || parsed.getDate() !== Number(day)) return null;

  return parsed;
}

/**
 * How much of the date an axis label needs to stay unambiguous.
 *
 * A weekday alone is fine across a week. Beyond that it repeats — a 30-day
 * range has four "Mon" bars with nothing to tell them apart — so longer ranges
 * switch to a day-and-month label instead.
 */
export type DayLabelStyle = "weekday" | "weekdayAndDay" | "dayAndMonth";

export function dayLabelStyleFor(pointCount: number): DayLabelStyle {
  if (pointCount <= 7) return "weekday";
  if (pointCount <= 14) return "weekdayAndDay";
  return "dayAndMonth";
}

const LABEL_OPTIONS: Record<DayLabelStyle, Intl.DateTimeFormatOptions> = {
  weekday: { weekday: "short" },
  weekdayAndDay: { weekday: "short", day: "numeric" },
  dayAndMonth: { day: "numeric", month: "short" },
};

/** A short axis label for a calendar day, in the day the server actually meant. */
export function formatDayLabel(isoDate: string, style: DayLabelStyle = "weekday"): string {
  const date = parseLocalDate(isoDate);
  if (date === null) return isoDate;

  return date.toLocaleDateString(undefined, LABEL_OPTIONS[style]);
}

/** The full date, for tooltips — where there is room to be unambiguous. */
export function formatFullDay(isoDate: string): string {
  const date = parseLocalDate(isoDate);
  if (date === null) return isoDate;

  return date.toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

/**
 * Today as `YYYY-MM-DD` in the browser's own zone.
 *
 * `toISOString().slice(0, 10)` is the tempting one-liner and is wrong for the
 * same reason as the above: it yields the UTC day, which after 18:30 in Kolkata
 * or before 20:00 in New York is not the day on the user's clock.
 */
export function todayLocalIso(now: Date = new Date()): string {
  return toLocalIso(now);
}

/** `date` as `YYYY-MM-DD`, read off the local calendar rather than UTC. */
export function toLocalIso(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** The ISO day `days` before `from`, staying on the local calendar throughout. */
export function isoDaysAgo(days: number, from: Date = new Date()): string {
  const shifted = new Date(from.getFullYear(), from.getMonth(), from.getDate() - days);
  return toLocalIso(shifted);
}
