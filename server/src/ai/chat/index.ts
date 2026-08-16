import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";
import { GeminiChatProvider } from "./gemini.js";
import { MockChatProvider } from "./mock.js";
import type { ChatProvider } from "./types.js";

export type { ChatProvider, ChatTurnCallbacks, ToolExecutor } from "./types.js";

/**
 * Provider selection, on the same rule as vision: the mock is the default, and
 * choosing Gemini is explicit. The environment schema refuses to start with
 * `AI_PROVIDER=gemini` and no key, so "configured for Gemini but quietly
 * serving canned answers" is not a reachable state.
 */
let provider: ChatProvider | undefined;

export function getChatProvider(): ChatProvider {
  if (provider === undefined) {
    provider = createProvider();
    logger.info({ provider: provider.name }, "Chat provider selected");
  }
  return provider;
}

function createProvider(): ChatProvider {
  if (env.AI_PROVIDER === "gemini") {
    /* c8 ignore next 3 -- unreachable: env.ts refuses to start in this state */
    if (env.GEMINI_API_KEY === undefined) {
      throw new Error("AI_PROVIDER is gemini but GEMINI_API_KEY is unset.");
    }
    return new GeminiChatProvider(env.GEMINI_API_KEY, env.AI_CHAT_MODEL);
  }
  return new MockChatProvider();
}

/** Test seam: lets a suite install a stub without touching the environment. */
export function setChatProviderForTesting(next: ChatProvider | undefined): void {
  provider = next;
}
