import { AsyncLocalStorage } from "node:async_hooks";
import pino from "pino";
import { env, isTest } from "./env.js";

export interface RequestContext {
  requestId: string;
}

/**
 * Carries the request id from the middleware down to every log call without
 * threading it through function signatures. Any code running inside a request
 * can log and get correlation for free — which is the whole point, because the
 * original code logged bare `console.error("Error:", err.message)` lines that
 * could not be tied back to the request that produced them.
 */
export const requestContext = new AsyncLocalStorage<RequestContext>();

export function getRequestId(): string | undefined {
  return requestContext.getStore()?.requestId;
}

export const logger = pino({
  level: isTest ? "silent" : env.LOG_LEVEL,

  // Injected into every log line automatically, including lines emitted by
  // code that knows nothing about HTTP.
  mixin() {
    const requestId = getRequestId();
    return requestId === undefined ? {} : { requestId };
  },

  // Belt and braces: these should never be logged, but a future `logger.info({ req })`
  // would otherwise leak credentials into whatever aggregates the logs.
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "password",
      "passwordHash",
      "*.password",
      "*.passwordHash",
      "token",
      "*.token",
    ],
    censor: "[redacted]",
  },

  ...(env.LOG_PRETTY
    ? {
        transport: {
          target: "pino-pretty",
          options: { colorize: true, translateTime: "HH:MM:ss.l", ignore: "pid,hostname" },
        },
      }
    : {}),
});
