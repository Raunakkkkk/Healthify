import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, setAuthToken, setUnauthorizedHandler } from "./api-client";

/**
 * Session expiry, tested at the layer that detects it.
 *
 * The behaviour worth pinning down is not "a 401 signs you out" — it is the
 * three ways that can go wrong: firing on the login form's own rejection,
 * firing five times because five queries were in flight, and never firing again
 * after the user signs back in.
 */

function respondWith(status: number): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            error: { code: "UNAUTHORIZED", message: "Token expired", details: null },
          }),
          { status, headers: { "Content-Type": "application/json" } },
        ),
      ),
    ),
  );
}

async function expectRejection(promise: Promise<unknown>): Promise<void> {
  await expect(promise).rejects.toThrow();
}

describe("unauthorized handling", () => {
  let handler: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    handler = vi.fn();
    setUnauthorizedHandler(handler);
  });

  afterEach(() => {
    setUnauthorizedHandler(null);
    setAuthToken(null);
    vi.unstubAllGlobals();
  });

  it("reports an expired session when a token was sent", async () => {
    setAuthToken("a-token");
    respondWith(401);

    await expectRejection(api.get("/food-entries"));

    expect(handler).toHaveBeenCalledOnce();
  });

  it("stays silent for a 401 with no token — that is a failed sign-in, not an expiry", async () => {
    // The login form's own rejection. Treating it as an expiry would clear an
    // auth state that does not exist and redirect the user away from the page
    // they are trying to sign in on.
    respondWith(401);

    await expectRejection(api.post("/auth/login", { email: "a@b.co", password: "wrong" }));

    expect(handler).not.toHaveBeenCalled();
  });

  it("fires once when several in-flight requests all come back 401", async () => {
    setAuthToken("a-token");
    respondWith(401);

    // What every screen actually does: a handful of queries at once. Without
    // the guard each would clear the session and push its own navigation.
    await Promise.allSettled([
      api.get("/reports/summary"),
      api.get("/reports/trend"),
      api.get("/goals/active"),
      api.get("/food-entries"),
    ]);

    expect(handler).toHaveBeenCalledOnce();
  });

  it("re-arms after a new sign-in, so the next expiry is caught too", async () => {
    setAuthToken("expired-token");
    respondWith(401);
    await expectRejection(api.get("/food-entries"));
    expect(handler).toHaveBeenCalledOnce();

    // Signing back in issues a fresh token.
    setAuthToken("fresh-token");

    await expectRejection(api.get("/food-entries"));

    expect(handler).toHaveBeenCalledTimes(2);
  });

  it("ignores other failures", async () => {
    setAuthToken("a-token");
    respondWith(422);

    await expectRejection(api.post("/food-entries", {}));

    expect(handler).not.toHaveBeenCalled();
  });

  it("does not throw when no handler is registered", async () => {
    setUnauthorizedHandler(null);
    setAuthToken("a-token");
    respondWith(401);

    await expectRejection(api.get("/food-entries"));
  });
});
