import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ZodError, type ZodTypeAny } from "@healthify/shared";
import type { FieldError } from "@healthify/shared";
import { ValidationError } from "../errors/AppError.js";

/**
 * Request validation driven by the schemas in `@healthify/shared` — the same
 * objects the web client uses for its forms.
 *
 * The parsed result replaces the raw input, so handlers receive coerced,
 * defaulted, typed values and never touch `req.body` directly. Failures become
 * a `ValidationError`, which the error middleware renders in the standard
 * envelope with per-field details the client maps onto its inputs.
 */

function toFieldErrors(error: ZodError): FieldError[] {
  return error.issues.map((issue) => ({
    field: issue.path.join(".") || "(root)",
    message: issue.message,
  }));
}

/** Where the parsed value is stashed, since Express 4's `req.query` is writable but typed readonly. */
export const VALIDATED = Symbol("validated");

interface ValidatedRequest extends Request {
  [VALIDATED]?: { body?: unknown; query?: unknown; params?: unknown };
}

function store(req: Request, key: "body" | "query" | "params", value: unknown): void {
  const target = req as ValidatedRequest;
  target[VALIDATED] ??= {};
  target[VALIDATED][key] = value;
}

/** Reads what `validateBody`/`validateQuery` parsed. Throws if the route forgot to validate. */
export function validated<T>(req: Request, key: "body" | "query" | "params"): T {
  const value = (req as ValidatedRequest)[VALIDATED]?.[key];
  if (value === undefined) {
    throw new Error(
      `Handler read validated ${key} but no validate${key[0]?.toUpperCase()}${key.slice(1)} middleware ran for this route.`,
    );
  }
  return value as T;
}

function make(source: "body" | "query" | "params", schema: ZodTypeAny): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      store(req, source, schema.parse(req[source]));
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        next(new ValidationError(toFieldErrors(error)));
        return;
      }
      next(error);
    }
  };
}

export const validateBody = (schema: ZodTypeAny): RequestHandler => make("body", schema);
export const validateQuery = (schema: ZodTypeAny): RequestHandler => make("query", schema);
export const validateParams = (schema: ZodTypeAny): RequestHandler => make("params", schema);
