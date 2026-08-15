import {
  ERROR_STATUS,
  type ApiErrorEnvelope,
  type ErrorCode,
  type FieldError,
} from "@healthify/shared";

/**
 * Every error the application raises deliberately.
 *
 * Anything that is NOT an `AppError` reaching the error middleware is by
 * definition a bug: it gets logged with its stack and reported to the caller as
 * a generic `INTERNAL_ERROR`, so an unexpected failure can never leak a stack
 * trace, a SQL fragment, or a driver message to the client.
 */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details: FieldError[] | null;

  constructor(code: ErrorCode, message: string, details: FieldError[] | null = null) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.status = ERROR_STATUS[code];
    this.details = details;
    Error.captureStackTrace?.(this, new.target);
  }

  toEnvelope(): ApiErrorEnvelope {
    return { error: { code: this.code, message: this.message, details: this.details } };
  }
}

// --- validation ---------------------------------------------------------------

export class ValidationError extends AppError {
  constructor(details: FieldError[], message = "The request contains invalid values.") {
    super("VALIDATION_ERROR", message, details);
  }
}

export class InvalidDateRangeError extends AppError {
  constructor(message = "`from` must be on or before `to`.") {
    super("INVALID_DATE_RANGE", message);
  }
}

export class InvalidPaginationError extends AppError {
  constructor(message = "Invalid pagination parameters.") {
    super("INVALID_PAGINATION", message);
  }
}

// --- resources ----------------------------------------------------------------

/**
 * Raised both when an entry does not exist and when it belongs to somebody
 * else. Returning 403 for the second case would confirm that the id exists and
 * leak the id space, so the two are deliberately indistinguishable.
 */
export class EntryNotFoundError extends AppError {
  constructor(message = "Food entry not found.") {
    super("ENTRY_NOT_FOUND", message);
  }
}

export class GoalNotFoundError extends AppError {
  constructor(message = "Goal not found.") {
    super("GOAL_NOT_FOUND", message);
  }
}

export class GoalNotSetError extends AppError {
  constructor(message = "No health goal is set for this date.") {
    super("GOAL_NOT_SET", message);
  }
}

export class GoalOverlapError extends AppError {
  constructor(message = "This goal's date range overlaps an existing goal.") {
    super("GOAL_OVERLAP", message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Resource not found.") {
    super("NOT_FOUND", message);
  }
}

// --- images & ai --------------------------------------------------------------

export class InvalidImageTypeError extends AppError {
  constructor(message = "Unsupported image type. Upload a JPEG, PNG or WebP image.") {
    super("INVALID_IMAGE_TYPE", message);
  }
}

export class ImageTooLargeError extends AppError {
  constructor(maxMb: number) {
    super("IMAGE_TOO_LARGE", `Image is too large. The maximum size is ${maxMb} MB.`);
  }
}

export class AiExtractionFailedError extends AppError {
  constructor(
    message = "We couldn't reliably extract nutrition from this image. Try again, or enter it manually.",
  ) {
    super("AI_EXTRACTION_FAILED", message);
  }
}

export class AiUnavailableError extends AppError {
  constructor(message = "The AI provider is not configured.") {
    super("AI_UNAVAILABLE", message);
  }
}

// --- auth ---------------------------------------------------------------------

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required.") {
    super("UNAUTHORIZED", message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You do not have permission to perform this action.") {
    super("FORBIDDEN", message);
  }
}

export class EmailAlreadyRegisteredError extends AppError {
  constructor(message = "An account with this email already exists.") {
    super("EMAIL_ALREADY_REGISTERED", message);
  }
}
