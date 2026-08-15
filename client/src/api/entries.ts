import type {
  FoodEntryCreate,
  FoodEntryDto,
  FoodEntryUpdate,
  MealType,
  Page,
} from "@healthify/shared";
import { api } from "@/lib/api-client";

/**
 * One module per resource. Request and response types come from
 * `@healthify/shared` — the same definitions the API validates against — so a
 * field renamed on the server is a compile error here rather than `undefined`
 * appearing in the UI.
 */

/**
 * Each field is explicitly `| undefined` so callers can pass an unset filter
 * straight through under `exactOptionalPropertyTypes`. The client strips
 * undefined values before building the query string.
 */
export interface EntryListParams {
  page?: number | undefined;
  pageSize?: number | undefined;
  from?: string | undefined;
  to?: string | undefined;
  mealType?: MealType | undefined;
  search?: string | undefined;
  sort?: ("consumedAt" | "-consumedAt" | "calories" | "-calories") | undefined;
}

export const entriesApi = {
  list: (params: EntryListParams = {}) =>
    api.get<Page<FoodEntryDto>>("/food-entries", { searchParams: { ...params } }),

  get: (id: string) => api.get<FoodEntryDto>(`/food-entries/${id}`),

  create: (body: FoodEntryCreate) => api.post<FoodEntryDto>("/food-entries", body),

  update: (id: string, body: FoodEntryUpdate) =>
    api.patch<FoodEntryDto>(`/food-entries/${id}`, body),

  remove: (id: string) => api.delete(`/food-entries/${id}`),
};
