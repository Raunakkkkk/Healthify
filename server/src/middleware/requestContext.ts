import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { logger, requestContext } from "../config/logger.js";

const REQUEST_ID_HEADER = "x-request-id";

/**
 * A client-supplied id is echoed back so a request can be traced across a proxy
 * or a load balancer, but it is never trusted verbatim — it lands in response
 * headers and log files, so anything outside this character set or over this
 * length is discarded in favour of a generated id.
 */
const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{1,128}$/;

function resolveRequestId(req: Request): string {
  const supplied = req.header(REQUEST_ID_HEADER);
  return supplied !== undefined && SAFE_REQUEST_ID.test(supplied) ? supplied : randomUUID();
}

/**
 * Must be registered before every other middleware, so that anything logged
 * during a request — including failures inside other middleware — carries the
 * same id that the caller sees in the response header.
 */
export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  const requestId = resolveRequestId(req);
  res.setHeader("X-Request-Id", requestId);

  requestContext.run({ requestId }, () => {
    const startedAt = process.hrtime.bigint();

    // Registered inside `run`, so the listener inherits the context and the
    // completion line is correlated with everything else the request logged.
    res.on("finish", () => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      const line = {
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        durationMs: Math.round(durationMs * 100) / 100,
      };
      const message = `${req.method} ${req.originalUrl} -> ${res.statusCode}`;

      if (res.statusCode >= 500) logger.error(line, message);
      else if (res.statusCode >= 400) logger.warn(line, message);
      else logger.info(line, message);
    });

    next();
  });
}
