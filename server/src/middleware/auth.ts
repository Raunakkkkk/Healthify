import type { NextFunction, Request, Response } from "express";
import { UnauthorizedError } from "../errors/AppError.js";
import { verifyToken } from "../services/authService.js";
import type { UserId } from "../repositories/types.js";

const BEARER_PREFIX = "Bearer ";

/**
 * The only place a `UserId` enters the system.
 *
 * Because `UserId` is a branded type, a repository call cannot be satisfied
 * with an arbitrary string — the value has to originate from a verified token
 * here. That turns "remember to scope this query to the current user" from a
 * convention into something the compiler checks.
 */
export interface AuthedRequest extends Request {
  userId?: UserId;
}

export function authenticate(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;

  if (header === undefined || !header.startsWith(BEARER_PREFIX)) {
    next(new UnauthorizedError());
    return;
  }

  try {
    req.userId = verifyToken(header.slice(BEARER_PREFIX.length).trim());
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Reads the authenticated user, or fails loudly.
 *
 * If this throws, a route was mounted without `authenticate` — a wiring bug, so
 * it is a 500 rather than a 401. Silently treating it as "not signed in" would
 * hide the mistake.
 */
export function requireUserId(req: AuthedRequest): UserId {
  if (req.userId === undefined) {
    throw new Error(
      "Route reached a handler requiring a user without the authenticate middleware.",
    );
  }
  return req.userId;
}
