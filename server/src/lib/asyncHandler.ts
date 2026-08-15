import type { NextFunction, Request, RequestHandler, Response } from "express";

/**
 * Forwards a rejected promise to Express's error middleware.
 *
 * Express 4 does not await handlers, so an async handler that throws produces
 * an unhandled rejection and a request that hangs until it times out — the
 * client sees no response at all rather than a 500. Wrapping every async route
 * removes the try/catch that would otherwise have to be repeated in each one.
 *
 * (Express 5 handles this natively; this can be deleted on upgrade.)
 */
export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    handler(req, res, next).catch(next);
  };
}
