import express, { type Express } from "express";
import cors from "cors";
import helmet from "helmet";
import { corsOrigins } from "./config/env.js";
import { requestContextMiddleware } from "./middleware/requestContext.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { healthRouter } from "./routes/health.js";
import { authRouter } from "./routes/auth.js";
import { entriesRouter } from "./routes/entries.js";
import { goalsRouter } from "./routes/goals.js";
import { reportsRouter } from "./routes/reports.js";
import { aiRouter } from "./routes/ai.js";

export const API_PREFIX = "/api/v1";

/**
 * Builds the app without listening on a port, so integration tests can drive it
 * through supertest in-process.
 */
export function createApp(): Express {
  const app = express();

  // First, so that everything logged during a request — including failures in
  // the middleware below — carries the id the caller sees in the response.
  app.use(requestContextMiddleware);

  app.use(helmet());
  app.use(
    cors({
      origin: corsOrigins,
      credentials: true,
      exposedHeaders: ["X-Request-Id"],
    }),
  );
  app.use(express.json({ limit: "10mb" }));

  app.use(`${API_PREFIX}/health`, healthRouter);
  app.use(`${API_PREFIX}/auth`, authRouter);
  app.use(`${API_PREFIX}/food-entries`, entriesRouter);
  app.use(`${API_PREFIX}/goals`, goalsRouter);
  app.use(`${API_PREFIX}/reports`, reportsRouter);
  app.use(`${API_PREFIX}/ai`, aiRouter);

  // Order matters: unmatched routes become a NotFoundError so that a 404 uses
  // the same envelope as every other error, instead of Express's HTML page.
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
