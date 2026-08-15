/**
 * Proves the alternate-timezone run is actually running in that timezone.
 *
 * Without this, a `TZ` that failed to apply would leave the suite passing —
 * as an exact duplicate of the default run, testing nothing extra while
 * appearing to double the coverage. That is worse than not having the second
 * run at all, because it reads as evidence.
 *
 * The check is on the resolved offset rather than the zone name: the name can
 * be set without the runtime honouring it, and it is the offset that the code
 * under test actually depends on.
 */
const expected = process.env.TZ;

if (expected === undefined || expected === "") {
  throw new Error("This config exists to run under a specific TZ, but none was set.");
}

const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;

// January, to avoid a DST transition making the offset ambiguous.
const midwinter = new Date(Date.UTC(2026, 0, 15, 12, 0, 0));
const offsetMinutes = midwinter.getTimezoneOffset();

if (resolved !== expected) {
  throw new Error(
    `TZ was set to ${expected} but the runtime resolved ${resolved}. ` +
      "The alternate-timezone run would silently duplicate the default one.",
  );
}

// America/New_York is UTC-5 in January: 300 minutes *behind* UTC, which
// getTimezoneOffset reports as positive.
if (offsetMinutes <= 0) {
  throw new Error(
    `Expected a timezone west of UTC, but the offset is ${offsetMinutes} minutes. ` +
      "The date tests only exercise their interesting branch west of UTC.",
  );
}
