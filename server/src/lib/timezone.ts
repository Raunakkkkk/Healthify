/**
 * Converting between wall-clock time in a named zone and a UTC instant.
 *
 * `Date` has no notion of a zone other than UTC and the host's local zone, so
 * "20:00 in Asia/Kolkata" cannot be expressed directly. The standard technique
 * is to format an instant *into* the target zone, read the fields back, and
 * measure how far they drifted — that difference is the zone's offset at that
 * instant, including any DST in force.
 *
 * Reports do their day-bucketing in SQL (`AT TIME ZONE`), so this is not on the
 * query path; it exists for building instants from wall-clock descriptions,
 * which the seed script needs and tests assert against.
 */

const FIELDS = {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
} as const;

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** The zone's offset from UTC, in milliseconds, at the given instant. */
export function timeZoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    ...FIELDS,
  }).formatToParts(instant);

  const field = (type: Intl.DateTimeFormatPartTypes): number => {
    const value = parts.find((part) => part.type === type)?.value;
    return value === undefined ? 0 : Number(value);
  };

  const asIfUtc = Date.UTC(
    field("year"),
    field("month") - 1,
    field("day"),
    field("hour"),
    field("minute"),
    field("second"),
  );

  return asIfUtc - instant.getTime();
}

export interface WallClock {
  year: number;
  /** 1-12, matching how humans write dates rather than Date's 0-11. */
  month: number;
  day: number;
  hour?: number;
  minute?: number;
}

/**
 * The UTC instant at which the given wall-clock time occurs in `timeZone`.
 *
 * Solved by iteration: guess that the wall clock is UTC, measure the offset at
 * that guess, correct, then measure again. The second pass matters only near a
 * DST transition, where the offset at the guess differs from the offset at the
 * answer — one pass would land an hour out.
 */
export function zonedWallClockToUtc(wall: WallClock, timeZone: string): Date {
  const target = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour ?? 0, wall.minute ?? 0);

  let instant = new Date(target - timeZoneOffsetMs(new Date(target), timeZone));
  instant = new Date(target - timeZoneOffsetMs(instant, timeZone));

  return instant;
}

/** The calendar date (`YYYY-MM-DD`) on which an instant falls in `timeZone`. */
export function zonedDateString(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);

  const field = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? "";

  return `${field("year")}-${field("month")}-${field("day")}`;
}

/** Adds whole days to a `YYYY-MM-DD` string, staying in calendar space. */
export function addDays(dateString: string, days: number): string {
  const [year, month, day] = dateString.split("-").map(Number);
  const shifted = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + days));
  return shifted.toISOString().slice(0, 10);
}
