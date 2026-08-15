import type { ExtractionResultDto } from "@healthify/shared";
import { api } from "@/lib/api-client";

export const aiApi = {
  /**
   * Reads nutrition from a photo.
   *
   * Returns a draft — no entry exists yet. The values pre-fill the ordinary
   * meal form and the user saves them through the normal create endpoint.
   */
  extractNutrition: (file: File, signal?: AbortSignal) => {
    const body = new FormData();
    body.append("image", file);
    return api.post<ExtractionResultDto>(
      "/ai/extract-nutrition",
      body,
      signal === undefined ? {} : { signal },
    );
  },
};
