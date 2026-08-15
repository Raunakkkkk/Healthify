import type { GoalCreate, GoalDto, GoalUpdate, Page } from "@healthify/shared";
import { api } from "@/lib/api-client";

export const goalsApi = {
  list: (params: { page?: number; pageSize?: number } = {}) =>
    api.get<Page<GoalDto>>("/goals", { searchParams: { ...params } }),

  /** Rejects with an `ApiError` whose code is `GOAL_NOT_SET` when none applies. */
  active: (date?: string) => api.get<GoalDto>("/goals/active", { searchParams: { date } }),

  create: (body: GoalCreate) => api.post<GoalDto>("/goals", body),

  update: (id: string, body: GoalUpdate) => api.patch<GoalDto>(`/goals/${id}`, body),

  remove: (id: string) => api.delete(`/goals/${id}`),
};
