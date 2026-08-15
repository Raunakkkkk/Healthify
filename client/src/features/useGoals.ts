import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { GoalCreate, GoalDto, GoalUpdate } from "@healthify/shared";
import { goalsApi } from "@/api/goals";
import { ApiError } from "@/lib/api-client";
import { queryKeys } from "./queryKeys";

export function useGoals(page = 1, pageSize = 20) {
  return useQuery({
    queryKey: queryKeys.goals.list(page, pageSize),
    queryFn: () => goalsApi.list({ page, pageSize }),
  });
}

/**
 * The goal in force on a date, or `null` when none is.
 *
 * The API answers `GOAL_NOT_SET` (404) rather than returning null, so the
 * client can tell "no goal yet" apart from a failed request. That distinction
 * is translated into data here — a new user needs a guiding empty state, not an
 * error toast.
 */
export function useActiveGoal(date?: string) {
  return useQuery({
    queryKey: queryKeys.goals.active(date),
    queryFn: async (): Promise<GoalDto | null> => {
      try {
        return await goalsApi.active(date);
      } catch (error) {
        if (error instanceof ApiError && error.code === "GOAL_NOT_SET") return null;
        throw error;
      }
    },
  });
}

function useGoalMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      // Reports compare against goals, so a changed target changes every chart.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.goals.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.reports.all }),
      ]);
    },
  });
}

export function useCreateGoal() {
  return useGoalMutation((body: GoalCreate) => goalsApi.create(body));
}

export function useUpdateGoal() {
  return useGoalMutation(({ id, body }: { id: string; body: GoalUpdate }) =>
    goalsApi.update(id, body),
  );
}

export function useDeleteGoal() {
  return useGoalMutation((id: string) => goalsApi.remove(id));
}
