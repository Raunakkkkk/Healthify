/**
 * Turning a connection string into postgres.js options.
 *
 * This is a pure function with no I/O so it can be unit-tested, because getting
 * it wrong fails in a way that is genuinely hard to diagnose. Supabase exposes
 * three connection modes and they are NOT interchangeable:
 *
 *   direct              db.<ref>.supabase.co:5432   IPv6-only on the free tier
 *   session pooler      ...pooler.supabase.com:5432 supports prepared statements + DDL
 *   transaction pooler  ...pooler.supabase.com:6543 does NOT support prepared statements
 *
 * postgres.js prepares statements by default. Point it at the transaction
 * pooler without `prepare: false` and queries fail with errors that say nothing
 * about prepared statements — so the port is what we key off.
 *
 * Use the transaction pooler for the running app and the session pooler for
 * migrations (drizzle-kit issues DDL, which the transaction pooler cannot do).
 */

/** Ports on which PgBouncer runs in transaction mode. */
const TRANSACTION_POOLER_PORT = 6543;

/** Hosts that are always local, and therefore never need TLS. */
const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "0.0.0.0"]);

/**
 * libpq understands these; postgres.js either ignores them or chokes on them.
 * We read what we need out of them and drop them from the URL.
 */
const LIBPQ_ONLY_PARAMS = new Set([
  "sslmode",
  "channel_binding",
  "target_session_attrs",
  "connect_timeout",
  "options",
  "pgbouncer",
]);

export interface PostgresConnectionOptions {
  /** The connection string with libpq-only parameters removed. */
  url: string;
  /** `"require"` for anything remote; `false` for localhost. */
  ssl: "require" | false;
  /** False when talking to a transaction-mode pooler. */
  prepare: boolean;
}

export class InvalidDatabaseUrlError extends Error {}

export function buildPostgresOptions(rawUrl: string): PostgresConnectionOptions {
  const trimmed = rawUrl.trim();
  if (trimmed === "") {
    throw new InvalidDatabaseUrlError("Database URL is empty.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new InvalidDatabaseUrlError(
      `Database URL is not a valid URL. Expected postgresql://user:password@host:port/database`,
    );
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new InvalidDatabaseUrlError(
      `Unsupported database URL scheme "${parsed.protocol.replace(":", "")}". ` +
        `Expected "postgresql" or "postgres".`,
    );
  }

  if (parsed.hostname === "") {
    throw new InvalidDatabaseUrlError("Database URL is missing a host.");
  }

  const sslmode = parsed.searchParams.get("sslmode");
  const isLocal = LOCAL_HOSTNAMES.has(parsed.hostname);

  // An explicit sslmode always wins; otherwise anything non-local gets TLS.
  // Supabase rejects unencrypted connections, so defaulting to `require` for
  // remote hosts is both correct and the safer failure direction.
  let ssl: "require" | false;
  if (sslmode === "disable") {
    ssl = false;
  } else if (sslmode !== null) {
    ssl = "require";
  } else {
    ssl = isLocal ? false : "require";
  }

  // Default port is 5432 when the URL omits it, which is the safe assumption:
  // a missing port is never the transaction pooler.
  const port = parsed.port === "" ? 5432 : Number(parsed.port);
  const isTransactionPooler = port === TRANSACTION_POOLER_PORT;

  for (const param of LIBPQ_ONLY_PARAMS) {
    parsed.searchParams.delete(param);
  }

  return {
    url: parsed.toString(),
    ssl,
    prepare: !isTransactionPooler,
  };
}

/**
 * True when the URL points at a transaction-mode pooler, which cannot run DDL.
 * Migrations check this so the failure is a readable message instead of a
 * confusing error from inside drizzle-kit.
 */
export function isTransactionPoolerUrl(rawUrl: string): boolean {
  try {
    return new URL(rawUrl.trim()).port === String(TRANSACTION_POOLER_PORT);
  } catch {
    return false;
  }
}
