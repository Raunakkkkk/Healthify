/**
 * The single error vocabulary for the whole system.
 *
 * Both halves of the app import from here: the API to raise errors, the client
 * to branch on them. That is the entire point — before this existed, the client
 * could only tell errors apart by string-matching English prose.
 */

/**
 * Every error the API can return, mapped to the HTTP status it is sent with.
 *
 * A handful of these have no thrower today — `INVALID_DATE_RANGE` and
 * `INVALID_PAGINATION` were superseded by schema validation, which reports the
 * offending field instead of a single opaque message, and `FORBIDDEN` by the
 * decision to answer 404 for another user's resource rather than confirm it
 * exists. They stay in the map because a client may still be branching on them
 * and because removing a code is a breaking change to the API's contract; the
 * unused `AppError` subclasses that produced them were deleted in Phase 8.
 */
export const ERROR_STATUS = {
  VALIDATION_ERROR: 422,
  INVALID_DATE_RANGE: 400,
  INVALID_PAGINATION: 400,
  ENTRY_NOT_FOUND: 404,
  GOAL_NOT_FOUND: 404,
  GOAL_NOT_SET: 404,
  GOAL_OVERLAP: 409,
  INVALID_IMAGE_TYPE: 415,
  IMAGE_TOO_LARGE: 413,
  AI_EXTRACTION_FAILED: 502,
  AI_UNAVAILABLE: 503,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  EMAIL_ALREADY_REGISTERED: 409,
  RATE_LIMITED: 429,
  NOT_FOUND: 404,
  METHOD_NOT_ALLOWED: 405,
  INTERNAL_ERROR: 500,
} as const satisfies Record<string, number>;

export type ErrorCode = keyof typeof ERROR_STATUS;

/** One field-level failure, used as `details` for VALIDATION_ERROR. */
export interface FieldError {
  /** Dot-path to the offending field, e.g. `micronutrients.sodium_mg`. */
  field: string;
  message: string;
}

export interface ApiErrorBody {
  code: ErrorCode;
  message: string;
  /** `FieldError[]` for VALIDATION_ERROR, otherwise `null`. */
  details: FieldError[] | null;
}

/** The shape of every non-2xx response body, without exception. */
export interface ApiErrorEnvelope {
  error: ApiErrorBody;
}

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === "string" && value in ERROR_STATUS;
}

/**
 * Narrows an arbitrary parsed response body to the error envelope. The client
 * uses this rather than trusting the status code alone, because a proxy or a
 * network appliance can return a non-2xx that never touched our API.
 */
export function isApiErrorEnvelope(value: unknown): value is ApiErrorEnvelope {
  if (typeof value !== "object" || value === null || !("error" in value)) return false;
  const { error } = value as { error: unknown };
  if (typeof error !== "object" || error === null) return false;
  return (
    "code" in error &&
    isErrorCode((error as { code: unknown }).code) &&
    "message" in error &&
    typeof (error as { message: unknown }).message === "string"
  );
}
