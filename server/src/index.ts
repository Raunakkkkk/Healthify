import { v2 as cloudinary } from "cloudinary";
import { createApp } from "./app.js";
import { env, isCloudinaryConfigured } from "./config/env.js";
import { logger } from "./config/logger.js";
import { closeDatabase } from "./db/client.js";

const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = env;

if (
  isCloudinaryConfigured &&
  CLOUDINARY_CLOUD_NAME !== undefined &&
  CLOUDINARY_API_KEY !== undefined &&
  CLOUDINARY_API_SECRET !== undefined
) {
  cloudinary.config({
    cloud_name: CLOUDINARY_CLOUD_NAME,
    api_key: CLOUDINARY_API_KEY,
    api_secret: CLOUDINARY_API_SECRET,
  });
} else {
  logger.warn("Cloudinary is not configured — uploaded images will not be stored.");
}

const app = createApp();
const server = app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, env: env.NODE_ENV, aiProvider: env.AI_PROVIDER },
    `API listening on http://localhost:${env.PORT}`,
  );
});

/**
 * Stop accepting connections, let in-flight requests finish, then release the
 * database pool. Without this, a redeploy can cut a request off mid-write.
 */
async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, "Shutting down");

  server.close(() => {
    void closeDatabase().then(() => {
      logger.info("Shutdown complete");
      process.exit(0);
    });
  });

  // Don't hang forever on a stuck connection.
  setTimeout(() => {
    logger.error("Forced shutdown after timeout");
    process.exit(1);
  }, 10_000).unref();
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

process.on("unhandledRejection", (reason) => {
  logger.error({ err: reason }, "Unhandled promise rejection");
});
