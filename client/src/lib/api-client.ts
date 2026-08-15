import {
  isApiErrorEnvelope,
  type ApiErrorEnvelope,
  type ErrorCode,
  type FieldError,
} from "@healthify/shared";

/**
 * The one place the client knows about the API's base URL, its auth header, and
 * its error envelope. Every request goes through here, so those three concerns
 * are defined once rather than re-implemented per feature.
 *
 * Replaces the axios instance in `lib/api.ts`, which is retained only until the
 * remaining Zustand stores are migrated (Phases 2-6), then deleted.
 */

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "/api/v1";
const TOKEN_STORAGE_KEY = "healthify.auth.token";

export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode | "NETWORK_ERROR";
  readonly details: FieldError[] | null;
  readonly requestId: string | null;

  constructor(init: {
    status: number;
    code: ErrorCode | "NETWORK_ERROR";
    message: string;
    details?: FieldError[] | null;
    requestId?: string | null;
  }) {
    super(init.message);
    this.name = "ApiError";
    this.status = init.status;
    this.code = init.code;
    this.details = init.details ?? null;
    this.requestId = init.requestId ?? null;
  }

  /**
   * Field errors keyed by field name, ready to hand to react-hook-form's
   * `setError`, so a server-side validation failure lands on the input that
   * caused it instead of in a generic toast.
   */
  get fieldErrors(): Record<string, string> {
    const result: Record<string, string> = {};
    for (const detail of this.details ?? []) {
      result[detail.field] ??= detail.message;
    }
    return result;
  }

  get isUnauthorized(): boolean {
    return this.status === 401;
  }
}

/**
 * Called once when the API rejects a request as unauthenticated.
 *
 * A callback rather than a direct import of the auth store, because this module
 * is the lowest layer in the client and must not depend on React state, on the
 * router, or on anything that imports it back. `App` registers the handler.
 *
 * The guard is the whole point. Every screen fires several queries at once, so
 * an expired token produces four or five simultaneous 401s; without it, each
 * would clear the session and push a navigation, and the redirects would race.
 * It resets on the next successful response, so a later expiry is handled again
 * rather than silently ignored for the life of the tab.
 */
type UnauthorizedHandler = () => void;

let onUnauthorized: UnauthorizedHandler | null = null;
let handlingUnauthorized = false;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  onUnauthorized = handler;
}

function reportUnauthorized(): void {
  if (handlingUnauthorized || onUnauthorized === null) return;
  handlingUnauthorized = true;
  onUnauthorized();
}

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setAuthToken(token: string | null): void {
  if (token === null) localStorage.removeItem(TOKEN_STORAGE_KEY);
  else localStorage.setItem(TOKEN_STORAGE_KEY, token);
  // A fresh token means the previous expiry is dealt with; re-arm the guard so
  // this session's own eventual expiry is caught.
  if (token !== null) handlingUnauthorized = false;
}

export type QueryValue = string | number | boolean | null | undefined;

export interface RequestOptions {
  searchParams?: Record<string, QueryValue>;
  signal?: AbortSignal;
}

function buildUrl(path: string, searchParams: RequestOptions["searchParams"]): string {
  const url = `${BASE_URL}${path}`;
  if (searchParams === undefined) return url;

  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    // Skip empties so `?meal_type=` never reaches the API as a filter for the
    // empty string — the caller means "no filter".
    if (value === undefined || value === null || value === "") continue;
    query.append(key, String(value));
  }

  const serialised = query.toString();
  return serialised === "" ? url : `${url}?${serialised}`;
}

async function toApiError(response: Response): Promise<ApiError> {
  const requestId = response.headers.get("X-Request-Id");

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    // A gateway or proxy can return HTML; that is still a real failure and must
    // not surface as "Unexpected token < in JSON".
    return new ApiError({
      status: response.status,
      code: "INTERNAL_ERROR",
      message: `Request failed with status ${response.status}.`,
      requestId,
    });
  }

  if (isApiErrorEnvelope(body)) {
    const { error } = body as ApiErrorEnvelope;
    return new ApiError({
      status: response.status,
      code: error.code,
      message: error.message,
      details: error.details,
      requestId,
    });
  }

  return new ApiError({
    status: response.status,
    code: "INTERNAL_ERROR",
    message: `Request failed with status ${response.status}.`,
    requestId,
  });
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  options: RequestOptions = {},
): Promise<T> {
  const token = getAuthToken();
  const isFormData = body instanceof FormData;

  const headers: Record<string, string> = {};
  if (token !== null) headers.Authorization = `Bearer ${token}`;
  // Setting Content-Type on FormData would omit the multipart boundary.
  if (body !== undefined && !isFormData) headers["Content-Type"] = "application/json";

  const init: RequestInit = { method, headers };
  if (body !== undefined) init.body = isFormData ? body : JSON.stringify(body);
  if (options.signal !== undefined) init.signal = options.signal;

  let response: Response;
  try {
    response = await fetch(buildUrl(path, options.searchParams), init);
  } catch (cause) {
    // fetch only rejects when the request never completed — DNS failure, the
    // API being down, or an aborted request. Status codes are not errors here.
    if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
    throw new ApiError({
      status: 0,
      code: "NETWORK_ERROR",
      message: "Could not reach the server. Check your connection and try again.",
    });
  }

  if (!response.ok) {
    const error = await toApiError(response);
    /*
      Only when a token was actually sent. A 401 from the login endpoint means
      "those credentials are wrong" — a normal, expected answer that the form
      reports in place. Treating it as a session expiry would clear an auth
      state that does not exist and bounce the user off the page they are
      trying to sign in on.
    */
    if (error.status === 401 && token !== null) reportUnauthorized();
    throw error;
  }

  // 204 No Content, which DELETE returns.
  if (response.status === 204) return undefined as T;

  return (await response.json()) as T;
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => request<T>("GET", path, undefined, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>("POST", path, body, options),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>("PUT", path, body, options),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>("PATCH", path, body, options),
  delete: <T = void>(path: string, options?: RequestOptions) =>
    request<T>("DELETE", path, undefined, options),
};
