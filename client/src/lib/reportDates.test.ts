import { describe, expect, it } from "vitest";
import {
  dayLabelStyleFor,
  formatDayLabel,
  isoDaysAgo,
  parseLocalDate,
  toLocalIso,
  todayLocalIso,
} from "./reportDates";

/**
 * The point of these tests is the timezone behaviour. They run under whatever
 * zone the suite is started in — `npm run test:tz` runs the client suite a
 * second time under America/New_York, where the naive implementation fails.
 */

describe("parseLocalDate", () => {
  it("keeps the calendar day the server sent, whatever the browser zone", () => {
    const parsed = parseLocalDate("2026-08-15");

    expect(parsed).not.toBeNull();
    expect(parsed?.getFullYear()).toBe(2026);
    expect(parsed?.getMonth()).toBe(7);
    expect(parsed?.getDate()).toBe(15);
  });

  it("does not agree with `new Date(iso)` west of UTC — which is the bug", () => {
    // `new Date("2026-08-15")` is UTC midnight. Read back through a western
    // zone it is the 14th. This asserts the two differ there and match in UTC
    // or east of it, so the test is meaningful in every zone rather than
    // silently vacuous in most of them.
    const naive = new Date("2026-08-15");
    const offsetMinutes = naive.getTimezoneOffset();
    const local = parseLocalDate("2026-08-15");

    expect(local).not.toBeNull();
    if (offsetMinutes > 0) {
      // West of UTC: the naive parse lands on the previous day.
      expect(naive.getDate()).not.toBe(local?.getDate());
    } else {
      expect(naive.getDate()).toBe(local?.getDate());
    }
  });

  it("rejects a date that does not exist rather than rolling it forward", () => {
    // `new Date(2026, 1, 30)` silently becomes March 2.
    expect(parseLocalDate("2026-02-30")).toBeNull();
  });

  it("rejects malformed input instead of yielding an Invalid Date", () => {
    expect(parseLocalDate("15-08-2026")).toBeNull();
    expect(parseLocalDate("2026-08-15T12:00:00Z")).toBeNull();
    expect(parseLocalDate("")).toBeNull();
  });

  it("accepts a leap day in a leap year and refuses it otherwise", () => {
    expect(parseLocalDate("2024-02-29")).not.toBeNull();
    expect(parseLocalDate("2026-02-29")).toBeNull();
  });
});

describe("formatDayLabel", () => {
  it("labels the day the server meant", () => {
    // 2026-08-15 is a Saturday.
    expect(formatDayLabel("2026-08-15", "weekday")).toBe("Sat");
  });

  it("falls back to the raw value rather than rendering Invalid Date", () => {
    expect(formatDayLabel("not-a-date")).toBe("not-a-date");
  });

  it("includes the day number once weekdays start repeating", () => {
    expect(formatDayLabel("2026-08-15", "weekdayAndDay")).toContain("15");
    expect(formatDayLabel("2026-08-15", "dayAndMonth")).toContain("15");
  });
});

describe("dayLabelStyleFor", () => {
  it("uses bare weekdays only while they are still unique", () => {
    expect(dayLabelStyleFor(7)).toBe("weekday");
    expect(dayLabelStyleFor(8)).toBe("weekdayAndDay");
    expect(dayLabelStyleFor(30)).toBe("dayAndMonth");
    expect(dayLabelStyleFor(90)).toBe("dayAndMonth");
  });
});

describe("toLocalIso", () => {
  it("reads the local calendar, not the UTC one", () => {
    // 23:30 local on the 15th. `toISOString()` would say the 15th or the 16th
    // depending on the zone; the local calendar says the 15th everywhere.
    const lateEvening = new Date(2026, 7, 15, 23, 30);
    expect(toLocalIso(lateEvening)).toBe("2026-08-15");
  });

  it("pads single-digit months and days", () => {
    expect(toLocalIso(new Date(2026, 0, 5))).toBe("2026-01-05");
  });

  it("agrees with todayLocalIso for the same instant", () => {
    const now = new Date();
    expect(todayLocalIso(now)).toBe(toLocalIso(now));
  });
});

describe("isoDaysAgo", () => {
  it("counts back on the calendar, so a range is the length it claims", () => {
    expect(isoDaysAgo(6, new Date(2026, 7, 15))).toBe("2026-08-09");
  });

  it("crosses a month boundary correctly", () => {
    expect(isoDaysAgo(5, new Date(2026, 7, 2))).toBe("2026-07-28");
  });

  it("survives a spring-forward DST transition", () => {
    // Subtracting 86_400_000 ms per day breaks across a DST boundary because
    // one of those days is 23 hours long. Field arithmetic does not.
    expect(isoDaysAgo(7, new Date(2026, 2, 14))).toBe("2026-03-07");
  });
});
