import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, getAuthToken, setAuthToken } from "./api-client";

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
}

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  setAuthToken(null);
});

describe("api client", () => {
  it("parses a successful response", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ status: "ok" }));

    await expect(api.get<{ status: string }>("/health")).resolves.toEqual({ status: "ok" });
  });

  it("omits empty search params instead of sending them as empty filters", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ items: [] }));

    await api.get("/food-entries", {
      searchParams: { page: 1, meal_type: "", from: undefined, to: null },
    });

    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toContain("page=1");
    expect(url).not.toContain("meal_type");
    expect(url).not.toContain("from");
    expect(url).not.toContain("to");
  });

  it("turns the error envelope into an ApiError carrying the code", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        { error: { code: "ENTRY_NOT_FOUND", message: "Food entry not found.", details: null } },
        { status: 404, headers: { "X-Request-Id": "req-42" } },
      ),
    );

    const error = await api.get("/food-entries/missing").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe("ENTRY_NOT_FOUND");
    expect((error as ApiError).status).toBe(404);
    expect((error as ApiError).requestId).toBe("req-42");
  });

  it("exposes validation details keyed by field for form binding", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "The request contains invalid values.",
            details: [
              { field: "calories", message: "Must be at least 0" },
              { field: "quantity", message: "Must be greater than 0" },
            ],
          },
        },
        { status: 422 },
      ),
    );

    const error = (await api.post("/food-entries", {}).catch((e: unknown) => e)) as ApiError;

    expect(error.fieldErrors).toEqual({
      calories: "Must be at least 0",
      quantity: "Must be greater than 0",
    });
  });

  it("does not surface a JSON parse failure when the body is not JSON", async () => {
    fetchMock.mockResolvedValue(
      new Response("<html>502 Bad Gateway</html>", {
        status: 502,
        headers: { "Content-Type": "text/html" },
      }),
    );

    const error = (await api.get("/health").catch((e: unknown) => e)) as ApiError;

    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).toContain("502");
  });

  it("reports an unreachable API as a network error rather than a crash", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

    const error = (await api.get("/health").catch((e: unknown) => e)) as ApiError;

    expect(error.code).toBe("NETWORK_ERROR");
    expect(error.status).toBe(0);
  });

  it("returns undefined for 204 rather than trying to parse an empty body", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    await expect(api.delete("/food-entries/1")).resolves.toBeUndefined();
  });

  it("attaches the bearer token when one is stored", async () => {
    setAuthToken("token-abc");
    expect(getAuthToken()).toBe("token-abc");

    fetchMock.mockResolvedValue(jsonResponse({}));
    await api.get("/auth/me");

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer token-abc");
  });

  it("sends no auth header when signed out", async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));
    await api.get("/health");

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });
});
