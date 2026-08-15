import type {
  CalorieTrendPoint,
  DailySummary,
  DailyTotals,
  GoalComparison,
  MicronutrientTotal,
} from "@healthify/shared";
import { api } from "@/lib/api-client";

/**
 * The browser's own zone, sent on every report request.
 *
 * A calendar day only exists relative to a timezone, so leaving this to the
 * server means a user in Kolkata sees days that start at 05:30 local. Resolving
 * it here means the boundaries match what the user's clock says.
 */
export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

interface RangeParams {
  from: string;
  to: string;
}

export const reportsApi = {
  summary: (date?: string) =>
    api.get<DailySummary>("/reports/summary", {
      searchParams: { date, tz: browserTimeZone() },
    }),

  calorieTrend: (params: RangeParams) =>
    api.get<CalorieTrendPoint[]>("/reports/calories", {
      searchParams: { ...params, tz: browserTimeZone() },
    }),

  macros: (params: RangeParams) =>
    api.get<DailyTotals[]>("/reports/macros", {
      searchParams: { ...params, groupBy: "day", tz: browserTimeZone() },
    }),

  micros: (params: RangeParams) =>
    api.get<MicronutrientTotal[]>("/reports/micros", {
      searchParams: { ...params, tz: browserTimeZone() },
    }),

  goalComparison: (params: RangeParams) =>
    api.get<GoalComparison>("/reports/goals", {
      searchParams: { ...params, tz: browserTimeZone() },
    }),
};
