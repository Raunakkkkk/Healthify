import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { UnauthorizedError } from "../errors/AppError.js";

export interface AuthRequest extends Request {
  userId?: string;
}

const BEARER_PREFIX = "Bearer ";

/**
 * Narrows a decoded token to the one claim we rely on.
 *
 * The previous implementation cast the result of `jwt.verify` straight to
 * `{ userId: string }`. A token signed with the right secret but a different
 * payload shape would then have produced `req.userId === undefined`, and every
 * downstream query would have filtered on undefined instead of rejecting the
 * request. Verifying the signature is not the same as verifying the contents.
 */
function readUserId(payload: string | jwt.JwtPayload): string {
  if (typeof payload === "string" || typeof payload.userId !== "string") {
    throw new UnauthorizedError("Invalid or expired token.");
  }
  return payload.userId;
}

export function authenticate(req: AuthRequest, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;

  if (header === undefined || !header.startsWith(BEARER_PREFIX)) {
    next(new UnauthorizedError());
    return;
  }

  const token = header.slice(BEARER_PREFIX.length).trim();

  try {
    // env.JWT_SECRET is validated at boot, so there is no `!` here and no
    // possibility of signing against `undefined`.
    req.userId = readUserId(jwt.verify(token, env.JWT_SECRET));
    next();
  } catch {
    // Errors go through the shared envelope rather than an ad-hoc JSON body.
    next(new UnauthorizedError("Invalid or expired token."));
  }
}
