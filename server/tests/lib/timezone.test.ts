import { describe, expect, it } from "vitest";
import {
  addDays,
  isValidTimeZone,
  timeZoneOffsetMs,
  zonedDateString,
  zonedWallClockToUtc,
} from "../../src/lib/timezone.js";

const HOUR = 60 * 60 * 1000;

describe("timeZoneOffsetMs", () => {
  it("reports +5:30 for Asia/Kolkata", () => {
    expect(timeZoneOffsetMs(new Date("2026-08-15T00:00:00Z"), "Asia/Kolkata")).toBe(5.5 * HOUR);
  });

  it("reports 0 for UTC", () => {
    expect(timeZoneOffsetMs(new Date("2026-08-15T00:00:00Z"), "UTC")).toBe(0);
  });

  it("tracks DST for a zone that observes it", () => {
    const winter = timeZoneOffsetMs(new Date("2026-01-15T12:00:00Z"), "America/New_York");
    const summer = timeZoneOffsetMs(new Date("2026-07-15T12:00:00Z"), "America/New_York");

    expect(winter).toBe(-5 * HOUR);
    expect(summer).toBe(-4 * HOUR);
  });
});

describe("zonedWallClockToUtc", () => {
  it("converts an evening meal in Kolkata to the right UTC instant", () => {
    // 23:30 on the 15th in Kolkata is 18:00 UTC on the 15th.
    const instant = zonedWallClockToUtc(
      { year: 2026, month: 8, day: 15, hour: 23, minute: 30 },
      "Asia/Kolkata",
    );

    expect(instant.toISOString()).toBe("2026-08-15T18:00:00.000Z");
  });

  it("keeps a late-evening meal on its own local day", () => {
    // The regression this helper exists for: 23:30 local must not be filed
    // under the following day.
    const instant = zonedWallClockToUtc(
      { year: 2026, month: 8, day: 15, hour: 23, minute: 30 },
      "Asia/Kolkata",
    );

    expect(zonedDateString(instant, "Asia/Kolkata")).toBe("2026-08-15");
  });

  it("handles midnight as the start of the correct local day", () => {
    const instant = zonedWallClockToUtc({ year: 2026, month: 3, day: 1 }, "Asia/Kolkata");

    expect(instant.toISOString()).toBe("2026-02-28T18:30:00.000Z");
    expect(zonedDateString(instant, "Asia/Kolkata")).toBe("2026-03-01");
  });

  it("lands on the correct instant across a DST spring-forward", () => {
    // US DST began 2026-03-08, so 12:00 local on the 9th is 16:00 UTC (EDT, -4).
    const instant = zonedWallClockToUtc(
      { year: 2026, month: 3, day: 9, hour: 12 },
      "America/New_York",
    );

    expect(instant.toISOString()).toBe("2026-03-09T16:00:00.000Z");
    expect(zonedDateString(instant, "America/New_York")).toBe("2026-03-09");
  });

  it("round-trips every hour of a DST fall-back day", () => {
    for (let hour = 0; hour < 24; hour += 1) {
      const instant = zonedWallClockToUtc(
        { year: 2026, month: 11, day: 1, hour },
        "America/New_York",
      );
      expect(zonedDateString(instant, "America/New_York")).toBe("2026-11-01");
    }
  });
});

describe("zonedDateString", () => {
  it("uses the local calendar date, not the UTC one", () => {
    const instant = new Date("2026-08-15T20:00:00Z"); // 01:30 on the 16th in Kolkata

    expect(zonedDateString(instant, "UTC")).toBe("2026-08-15");
    expect(zonedDateString(instant, "Asia/Kolkata")).toBe("2026-08-16");
  });
});

describe("addDays", () => {
  it("moves forward and backward in calendar space", () => {
    expect(addDays("2026-08-15", 1)).toBe("2026-08-16");
    expect(addDays("2026-08-15", -15)).toBe("2026-07-31");
  });

  it("crosses month and year boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29"); // leap year
  });
});

describe("isValidTimeZone", () => {
  it("accepts real zones and rejects invented ones", () => {
    expect(isValidTimeZone("Asia/Kolkata")).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus_Mons")).toBe(false);
  });
});
