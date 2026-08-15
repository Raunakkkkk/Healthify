import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { FoodEntryCreate, FoodEntryDto, FoodEntryUpdate, Page } from "@healthify/shared";
import { entriesApi, type EntryListParams } from "@/api/entries";
import { queryKeys } from "./queryKeys";

/**
 * Server state for food entries.
 *
 * Replaces the hand-rolled Zustand store, which kept its own `loading` and
 * `error` flags, refetched manually, and had no invalidation strategy — so
 * logging a meal updated the meals list but left the dashboard showing stale
 * totals until a reload.
 */

export function useEntries(params: EntryListParams) {
  return useQuery({
    queryKey: queryKeys.entries.list(params),
    queryFn: () => entriesApi.list(params),
    // Keeps the previous page visible while the next one loads, so paging does
    // not flash an empty table.
    placeholderData: (previous: Page<FoodEntryDto> | undefined) => previous,
  });
}

export function useEntry(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.entries.detail(id ?? ""),
    queryFn: () => entriesApi.get(id as string),
    enabled: id !== undefined,
  });
}

/**
 * Anything that changes an entry also changes the dashboard and every report,
 * so both key trees are invalidated together. Missing the second is how "I
 * logged a meal and the totals did not move" happens.
 */
function useEntryMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.entries.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.reports.all }),
      ]);
    },
  });
}

export function useCreateEntry() {
  return useEntryMutation((body: FoodEntryCreate) => entriesApi.create(body));
}

export function useUpdateEntry() {
  return useEntryMutation(({ id, body }: { id: string; body: FoodEntryUpdate }) =>
    entriesApi.update(id, body),
  );
}

export function useDeleteEntry() {
  return useEntryMutation((id: string) => entriesApi.remove(id));
}
