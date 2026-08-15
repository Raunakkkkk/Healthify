import type { NextFunction, Request, Response } from "express";
import { ZodError } from "@healthify/shared";
import { ERROR_STATUS, type ApiErrorEnvelope, type FieldError } from "@healthify/shared";
import { logger } from "../config/logger.js";
import { isProduction } from "../config/env.js";
import { AppError, NotFoundError } from "../errors/AppError.js";

/**
 * The one place a non-2xx response body is constructed.
 *
 * Controllers never build error responses themselves. Previously several did —
 * `res.status(404).json({ error: "Entry not found" })` — which produced a
 * second, incompatible error shape alongside the middleware's, with no code for
 * the client to branch on.
 */

function zodToFieldErrors(error: ZodError): FieldError[] {
  return error.issues.map((issue) => ({
    field: issue.path.join(".") || "(root)",
    message: issue.message,
  }));
}

/** Express's JSON body parser throws a SyntaxError carrying the raw body. */
function isBodyParseError(error: unknown): error is SyntaxError {
  return error instanceof SyntaxError && "body" in error;
}

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new NotFoundError(`No route matches ${req.method} ${req.path}.`));
}

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  // Express cannot change a response whose headers are already sent; handing it
  // back lets the default handler destroy the socket rather than throwing.
  if (res.headersSent) {
    next(error);
    return;
  }

  const envelope = toEnvelope(error);
  const status = ERROR_STATUS[envelope.error.code];

  if (status >= 500) {
    // Only unexpected failures carry a stack worth keeping. The request id is
    // attached automatically by the logger's mixin.
    logger.error({ err: error, code: envelope.error.code }, envelope.error.message);
  } else {
    logger.warn({ code: envelope.error.code }, envelope.error.message);
  }

  res.status(status).json(envelope);
}

function toEnvelope(error: unknown): ApiErrorEnvelope {
  if (error instanceof AppError) {
    return error.toEnvelope();
  }

  if (error instanceof ZodError) {
    return {
      error: {
        code: "VALIDATION_ERROR",
        message: "The request contains invalid values.",
        details: zodToFieldErrors(error),
      },
    };
  }

  if (isBodyParseError(error)) {
    return {
      error: {
        code: "VALIDATION_ERROR",
        message: "Request body is not valid JSON.",
        details: null,
      },
    };
  }

  // Anything reaching here is a bug. In development the real message is useful;
  // in production it could expose internals, so it is replaced wholesale.
  const message =
    !isProduction && error instanceof Error
      ? error.message
      : "Something went wrong on our end. Please try again.";

  return { error: { code: "INTERNAL_ERROR", message, details: null } };
}
