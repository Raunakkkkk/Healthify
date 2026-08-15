import { ApiError } from "./api-client";

/**
 * A message worth showing a user.
 *
 * The API's messages are written to be read, so they are used as-is. Anything
 * that is not an `ApiError` is an unexpected client-side failure whose message
 * would be meaningless ("Cannot read properties of undefined"), so it is
 * replaced.
 */
export function describeError(error: unknown, fallback = "Something went wrong."): string {
  if (error instanceof ApiError) return error.message;
  return fallback;
}

/** Field-level messages from a 422, ready for a form to display. */
export function fieldErrorsOf(error: unknown): Record<string, string> {
  return error instanceof ApiError ? error.fieldErrors : {};
}
