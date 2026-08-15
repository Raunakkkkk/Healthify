import type { getDb } from "../db/client.js";

/**
 * Repositories accept either the pool or an open transaction, so a service can
 * compose several writes atomically without the repository knowing about it.
 *
 * `Db` is derived from `getDb` rather than written out as `PostgresJsDatabase`:
 * the latter's default generic parameter does not match what drizzle actually
 * returns, so the union silently collapses to just the transaction type and
 * every default argument stops type-checking.
 */
export type Db = ReturnType<typeof getDb>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type Executor = Db | Tx;

/**
 * A branded user id.
 *
 * Every repository method takes this as its first parameter. Branding it means
 * an arbitrary string cannot be passed by accident — the only way to obtain one
 * is `asUserId`, which the authentication middleware calls once. That turns
 * "remember to scope this query" from a convention into a type error.
 */
export type UserId = string & { readonly __brand: "UserId" };

export function asUserId(value: string): UserId {
  return value as UserId;
}
