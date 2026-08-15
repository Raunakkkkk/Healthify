import { Router } from "express";
import type { HealthResponse } from "@healthify/shared";
import { pingDatabase } from "../db/client.js";

export const healthRouter: Router = Router();

/**
 * Always responds 200, even when the database is unreachable.
 *
 * A probe that returns 503 on a dependency failure is indistinguishable, from
 * the client's side, from the API being down — and those two need different
 * messages in the UI. Reporting dependency state in the body keeps both facts
 * available to whoever is asking.
 */
healthRouter.get("/", async (_req, res) => {
  const databaseUp = await pingDatabase();

  const body: HealthResponse = {
    status: databaseUp ? "ok" : "degraded",
    database: databaseUp ? "ok" : "error",
    version: process.env.npm_package_version ?? "1.0.0",
    timestamp: new Date().toISOString(),
  };

  res.json(body);
});
