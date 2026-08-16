import { existsSync } from "node:fs";
import path from "node:path";
import { config as loadDotenv } from "dotenv";
import { z } from "@healthify/shared";

/**
 * `.env` lives at the repository root, but npm workspaces run this package with
 * `cwd` set to `server/` — so dotenv's default lookup misses it entirely and
 * every variable appears unset. Walk up until we find one.
 *
 * Bounded to five levels so a machine with no `.env` at all (production, where
 * real environment variables are set by the platform) fails fast rather than
 * walking to the filesystem root.
 */
function findEnvFile(startDir: string): string | undefined {
  let dir = startDir;
  for (let depth = 0; depth < 5; depth += 1) {
    const candidate = path.join(dir, ".env");
    if (existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return undefined;
}

const envFile = findEnvFile(process.cwd());
// Real environment variables always win; dotenv does not overwrite them.
if (envFile !== undefined) loadDotenv({ path: envFile });

/**
 * Environment parsing, done once, at boot.
 *
 * The rule this file exists to enforce: `process.env` is read HERE and nowhere
 * else. Everything downstream imports the parsed, typed `env` object. The
 * original code scattered `process.env.X` reads across a dozen modules with
 * non-null assertions, so a missing variable surfaced as a runtime crash deep
 * inside a request instead of a refusal to start.
 */

/** Rejected in production — this is the value shipped in `.env.example`. */
const PLACEHOLDER_JWT_SECRET = "change-me-to-a-long-random-string";

const booleanish = z
  .enum(["true", "false", "1", "0"])
  .transform((value) => value === "true" || value === "1");

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(8000),

    // --- database -----------------------------------------------------------
    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
    /** Session pooler (port 5432). Falls back to DATABASE_URL when unset. */
    MIGRATION_DATABASE_URL: z.string().min(1).optional(),

    // --- auth ---------------------------------------------------------------
    JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
    JWT_EXPIRES_IN: z.string().default("7d"),

    // --- http ---------------------------------------------------------------
    /** Comma-separated list of allowed browser origins. */
    CORS_ORIGINS: z.string().default("http://localhost:3000"),

    /**
     * How many reverse proxies sit in front of the API.
     *
     * Off by default, and deliberately opt-in rather than inferred. With it
     * off behind a proxy, `req.ip` is the *proxy's* address for every request,
     * so the login rate limiter buckets all users into one — twenty bad
     * passwords from anybody locks out everyone. With it on when there is no
     * proxy, any client can set `X-Forwarded-For` and get a fresh budget per
     * request, which removes the limiter entirely.
     *
     * Neither default is safe in the other's deployment, so the operator has
     * to say. `1` is right for a single proxy (Render, Railway, Fly).
     */
    TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),

    // --- behaviour ----------------------------------------------------------
    /** IANA zone used to bucket report days when a request omits `tz`. */
    APP_TIMEZONE: z.string().default("Asia/Kolkata"),

    // --- ai -----------------------------------------------------------------
    AI_PROVIDER: z.enum(["mock", "gemini"]).default("mock"),
    GEMINI_API_KEY: z.string().min(1).optional(),
    /** Vision model, for reading a photo. Accuracy matters more than speed. */
    AI_MODEL: z.string().default("gemini-3.5-flash"),

    /**
     * Chat model, chosen for latency instead.
     *
     * The two jobs have opposite priorities. Extraction runs once behind a
     * spinner the user expects to wait on; a chat turn is a conversation, and
     * an agent loop multiplies whatever the per-call latency is by the number
     * of tool round trips. Measured on the same "log 2 eggs" request, the
     * vision-grade model took 13-27 seconds per call and intermittently
     * returned 503; the lite model answers in about 3.
     */
    AI_CHAT_MODEL: z.string().default("gemini-3.1-flash-lite"),
    AI_MAX_IMAGE_MB: z.coerce.number().positive().max(25).default(5),

    // --- images (optional; extraction degrades gracefully without them) ------
    CLOUDINARY_CLOUD_NAME: z.string().min(1).optional(),
    CLOUDINARY_API_KEY: z.string().min(1).optional(),
    CLOUDINARY_API_SECRET: z.string().min(1).optional(),

    // --- logging ------------------------------------------------------------
    LOG_LEVEL: z
      .enum(["silent", "fatal", "error", "warn", "info", "debug", "trace"])
      .default("info"),
    /** Human-readable logs for local work; JSON everywhere else. */
    LOG_PRETTY: booleanish.default("false"),
  })
  .superRefine((value, ctx) => {
    if (value.AI_PROVIDER === "gemini" && value.GEMINI_API_KEY === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["GEMINI_API_KEY"],
        message:
          'AI_PROVIDER is "gemini" but GEMINI_API_KEY is not set. Use AI_PROVIDER=mock to run without a key.',
      });
    }

    if (value.NODE_ENV === "production" && value.JWT_SECRET === PLACEHOLDER_JWT_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["JWT_SECRET"],
        message:
          "JWT_SECRET is still the example placeholder. Generate a real secret before running in production.",
      });
    }

    if (value.APP_TIMEZONE !== "" && !isValidTimeZone(value.APP_TIMEZONE)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["APP_TIMEZONE"],
        message: `"${value.APP_TIMEZONE}" is not a valid IANA time zone (expected something like "Asia/Kolkata").`,
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

function isValidTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** Exported for tests; the app uses the eagerly-parsed `env` below. */
export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");
    throw new Error(
      `Invalid environment configuration:\n${details}\n\nSee .env.example for the full list.`,
    );
  }

  return result.data;
}

/**
 * Parsed at import time so a misconfigured deployment fails immediately and
 * loudly, rather than at the first request that happens to need the variable.
 */
export const env: Env = parseEnv(process.env);

export const isProduction = env.NODE_ENV === "production";
export const isTest = env.NODE_ENV === "test";

/** CORS origins as a list; the raw value is comma-separated for 12-factor friendliness. */
export const corsOrigins: string[] = env.CORS_ORIGINS.split(",")
  .map((origin) => origin.trim())
  .filter((origin) => origin !== "");

/** Migrations need DDL, which the transaction pooler cannot do. */
export const migrationDatabaseUrl: string = env.MIGRATION_DATABASE_URL ?? env.DATABASE_URL;

export const isCloudinaryConfigured: boolean =
  env.CLOUDINARY_CLOUD_NAME !== undefined &&
  env.CLOUDINARY_API_KEY !== undefined &&
  env.CLOUDINARY_API_SECRET !== undefined;
