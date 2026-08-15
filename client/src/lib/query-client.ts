import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "./api-client";

/**
 * Retrying a 4xx is pointless — the request was wrong and will stay wrong — and
 * it makes a validation failure take four times as long to surface. Only
 * network failures and 5xx are worth another attempt.
 */
function shouldRetry(failureCount: number, error: unknown): boolean {
  if (failureCount >= 2) return false;
  if (error instanceof ApiError) {
    return error.status === 0 || error.status >= 500;
  }
  return false;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: shouldRetry,
        // Nutrition data changes only when the user changes it, and every
        // mutation invalidates explicitly, so refetching on each window focus
        // is noise.
        refetchOnWindowFocus: false,
        staleTime: 30_000,
      },
      mutations: {
        retry: false,
      },
    },
  });
}
