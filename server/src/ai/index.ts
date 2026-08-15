import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { GeminiVisionProvider } from "./gemini.js";
import { MockVisionProvider } from "./mock.js";
import type { NutritionVisionProvider } from "./types.js";

export type { NutritionVisionProvider } from "./types.js";

/**
 * Provider selection.
 *
 * The mock is the default, so the application is fully usable — and fully
 * testable — with no API key and nothing installed. Choosing Gemini is an
 * explicit act (`AI_PROVIDER=gemini`), and the environment schema already
 * refuses to start if that is set without a key, so the "configured for Gemini
 * but silently falling back to fake data" state cannot exist.
 */
let provider: NutritionVisionProvider | undefined;

export function getVisionProvider(): NutritionVisionProvider {
  if (provider === undefined) {
    provider = createProvider();
    logger.info({ provider: provider.name, model: env.AI_MODEL }, "Vision provider selected");
  }
  return provider;
}

function createProvider(): NutritionVisionProvider {
  if (env.AI_PROVIDER === "gemini") {
    /* c8 ignore next 4 -- unreachable: env.ts refuses to start in this state */
    if (env.GEMINI_API_KEY === undefined) {
      throw new Error("AI_PROVIDER is gemini but GEMINI_API_KEY is unset.");
    }
    return new GeminiVisionProvider(env.GEMINI_API_KEY, env.AI_MODEL);
  }

  return new MockVisionProvider();
}

/** Test seam: lets a suite install a stub without touching the environment. */
export function setVisionProviderForTesting(next: NutritionVisionProvider | undefined): void {
  provider = next;
}
