import express, { type Express } from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { corsOrigins, env } from "./config/env.js";
import { logger } from "./config/logger.js";
import { requestContextMiddleware } from "./middleware/requestContext.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { healthRouter } from "./routes/health.js";

// --- legacy MongoDB routes ----------------------------------------------------
// These still run on Mongoose and are replaced by Postgres equivalents in
// Phase 2. They are mounted only when MONGODB_URI is configured, so the server
// boots and `/health` works during the migration window without a Mongo
// instance. Delete this block, and the imports, once Phase 2 lands.
import authRoutes from "./routes/auth.js";
import goalRoutes from "./routes/goals.js";
import entryRoutes from "./routes/entries.js";
import reportRoutes from "./routes/reports.js";
import aiRoutes from "./routes/ai.js";
import userRoutes from "./routes/user.js";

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

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
  });
  const aiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 15,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.use(`${API_PREFIX}/health`, healthRouter);

  if (env.MONGODB_URI === undefined) {
    logger.warn(
      "MONGODB_URI is not set — legacy Mongo-backed routes are disabled. " +
        "Only /health is available until the Phase 2 Postgres cutover.",
    );
  } else {
    app.use(`${API_PREFIX}/auth`, authLimiter, authRoutes);
    app.use(`${API_PREFIX}/goals`, goalRoutes);
    app.use(`${API_PREFIX}/entries`, entryRoutes);
    app.use(`${API_PREFIX}/reports`, reportRoutes);
    app.use(`${API_PREFIX}/ai`, aiLimiter, aiRoutes);
    app.use(`${API_PREFIX}/user`, userRoutes);
  }

  // Order matters: unmatched routes become a NotFoundError so that a 404 uses
  // the same envelope as every other error, instead of Express's HTML page.
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
