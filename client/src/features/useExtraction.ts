import { useMutation } from "@tanstack/react-query";
import { aiApi } from "@/api/ai";

/**
 * A mutation rather than a query, deliberately.
 *
 * Extraction is not idempotent from the user's point of view — each upload
 * costs a provider call and writes an `image_uploads` row — so it must never be
 * retried automatically, refetched on window focus, or served from a cache.
 * `useMutation` gives exactly that: it runs when asked and not otherwise.
 *
 * It also invalidates nothing, because it changes nothing the rest of the app
 * displays. No entry is created until the user saves the form.
 */
export function useExtractNutrition() {
  return useMutation({
    mutationFn: (file: File) => aiApi.extractNutrition(file),
    retry: false,
  });
}
