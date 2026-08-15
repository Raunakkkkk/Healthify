import { useQuery } from "@tanstack/react-query";
import { reportsApi } from "@/api/reports";
import { queryKeys } from "./queryKeys";

export function useDailySummary(date?: string) {
  return useQuery({
    queryKey: queryKeys.reports.summary(date),
    queryFn: () => reportsApi.summary(date),
  });
}

export function useCalorieTrend(from: string, to: string) {
  return useQuery({
    queryKey: queryKeys.reports.calories(from, to),
    queryFn: () => reportsApi.calorieTrend({ from, to }),
  });
}

export function useMacroBreakdown(from: string, to: string) {
  return useQuery({
    queryKey: queryKeys.reports.macros(from, to),
    queryFn: () => reportsApi.macros({ from, to }),
  });
}

export function useMicronutrients(from: string, to: string) {
  return useQuery({
    queryKey: queryKeys.reports.micros(from, to),
    queryFn: () => reportsApi.micros({ from, to }),
  });
}

export function useGoalComparison(from: string, to: string) {
  return useQuery({
    queryKey: queryKeys.reports.goalComparison(from, to),
    queryFn: () => reportsApi.goalComparison({ from, to }),
  });
}
