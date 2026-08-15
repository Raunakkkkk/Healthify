import { afterEach, describe, expect, it, vi } from "vitest";
import type { NextFunction, Request, Response } from "express";
import { z, ZodError } from "@healthify/shared";
import { errorHandler, notFoundHandler } from "../../src/middleware/errorHandler.js";
import {
  AppError,
  EntryNotFoundError,
  GoalOverlapError,
  ValidationError,
} from "../../src/errors/AppError.js";

/**
 * The error handler, tested directly.
 *
 * Every failure in the application ends here, and it is the only place a
 * non-2xx body is built — so a bug in it is a bug in every error the client
 * will ever see. The integration suite exercises the handler incidentally, on
 * the paths that happen to fail, which left the branches that matter most
 * uncovered: a thrown non-`Error`, a malformed JSON body, the production
 * message replacement, and the already-sent-headers case.
 *
 * Driven with a fake `res` rather than a real request, because what is being
 * asserted is the mapping from a thrown value to a status and an envelope —
 * routing it through HTTP first would only add ways for the test to be wrong.
 */

interface FakeResponse {
  headersSent: boolean;
  statusCode: number | null;
  body: unknown;
  status: (code: number) => FakeResponse;
  json: (payload: unknown) => FakeResponse;
}

function fakeResponse(headersSent = false): FakeResponse {
  const response: FakeResponse = {
    headersSent,
    statusCode: null,
    body: null,
    status(code) {
      response.statusCode = code;
      return response;
    },
    json(payload) {
      response.body = payload;
      return response;
    },
  };
  return response;
}

function handle(error: unknown, headersSent = false) {
  const response = fakeResponse(headersSent);
  const next = vi.fn();

  errorHandler(
    error,
    {} as Request,
    response as unknown as Response,
    next as unknown as NextFunction,
  );

  return { response, next };
}

/** What the client actually receives. */
function envelopeOf(response: FakeResponse) {
  return response.body as { error: { code: string; message: string; details: unknown } };
}

describe("errorHandler", () => {
  it("maps an AppError to its own code and status", () => {
    const { response } = handle(new EntryNotFoundError());

    expect(response.statusCode).toBe(404);
    expect(envelopeOf(response).error.code).toBe("ENTRY_NOT_FOUND");
    expect(envelopeOf(response).error.details).toBeNull();
  });

  it("uses the status the code maps to, not a status the thrower chose", () => {
    // A conflict is a 409 because GOAL_OVERLAP says so. Nothing at the throw
    // site names a number, which is what keeps the two consistent.
    const { response } = handle(new GoalOverlapError());

    expect(response.statusCode).toBe(409);
  });

  it("carries per-field details through a validation failure", () => {
    const { response } = handle(
      new ValidationError([{ field: "calories", message: "Calories must be a number." }]),
    );

    expect(response.statusCode).toBe(422);
    expect(envelopeOf(response).error.details).toEqual([
      { field: "calories", message: "Calories must be a number." },
    ]);
  });

  it("converts a raw ZodError into the same envelope shape", () => {
    // A schema parsed outside the `validate` middleware still has to produce
    // the one error shape — otherwise the client gets a raw Zod dump.
    const schema = z.object({ quantity: z.number(), unit: z.string() });
    const parsed = schema.safeParse({ quantity: "two" });

    expect(parsed.success).toBe(false);
    const { response } = handle(parsed.success ? null : parsed.error);

    expect(response.statusCode).toBe(422);
    expect(envelopeOf(response).error.code).toBe("VALIDATION_ERROR");
    expect(envelopeOf(response).error.details).toEqual([
      { field: "quantity", message: expect.stringContaining("number") },
      { field: "unit", message: expect.any(String) },
    ]);
  });

  it("names the root when a Zod issue has no path", () => {
    const error = new ZodError([{ code: "custom", path: [], message: "The whole body is wrong." }]);

    const { response } = handle(error);

    // `field: ""` would render as a blank label in the form; "(root)" at least
    // tells the reader the problem is not with any single input.
    expect(envelopeOf(response).error.details).toEqual([
      { field: "(root)", message: "The whole body is wrong." },
    ]);
  });

  it("reports malformed JSON as a validation failure, not a 500", () => {
    // Express's body parser throws a SyntaxError carrying the raw body. A
    // client that sent broken JSON made a bad request; calling it a server
    // error tells them to retry something that will never work.
    const parseError = Object.assign(new SyntaxError("Unexpected token } in JSON at position 4"), {
      body: '{"a":}',
    });

    const { response } = handle(parseError);

    expect(response.statusCode).toBe(422);
    expect(envelopeOf(response).error.message).toBe("Request body is not valid JSON.");
  });

  it("does not mistake an ordinary SyntaxError for a bad body", () => {
    const { response } = handle(new SyntaxError("Unexpected identifier"));

    expect(response.statusCode).toBe(500);
    expect(envelopeOf(response).error.code).toBe("INTERNAL_ERROR");
  });

  it("turns a thrown non-Error into a 500 rather than crashing", () => {
    // `throw "boom"` and `throw { code: 42 }` are legal and do happen, usually
    // from a dependency. The handler is the last line, so it cannot assume it
    // was handed an Error.
    for (const thrown of ["boom", { code: 42 }, null, undefined, 7]) {
      const { response } = handle(thrown);

      expect(response.statusCode).toBe(500);
      expect(envelopeOf(response).error.code).toBe("INTERNAL_ERROR");
      expect(typeof envelopeOf(response).error.message).toBe("string");
    }
  });

  it("hands an error back to Express once the response has started", () => {
    // Headers are already on the wire — the status cannot be changed. Writing
    // anyway would throw inside the handler and lose the original error.
    const { response, next } = handle(new Error("late failure"), true);

    expect(next).toHaveBeenCalledOnce();
    expect(response.statusCode).toBeNull();
    expect(response.body).toBeNull();
  });

  it("keeps a custom AppError message rather than replacing it", () => {
    const { response } = handle(new AppError("FORBIDDEN", "You cannot edit a shared goal."));

    expect(response.statusCode).toBe(403);
    expect(envelopeOf(response).error.message).toBe("You cannot edit a shared goal.");
  });
});

/**
 * `isProduction` is resolved once at module load, so switching it means loading
 * the module graph again.
 *
 * Everything the reloaded handler is tested with must come from that *same*
 * reload. Importing `GoalOverlapError` from the outer scope instead produces
 * two distinct `AppError` classes, `instanceof` returns false, and a deliberate
 * 409 is reported as an unexpected 500 — which is precisely the dual-instance
 * failure a duplicated Zod install once caused here, reproduced by the test
 * technique rather than by the packaging. Production loads one graph, so the
 * hazard is the test's, not the application's.
 */
async function loadProductionHandler() {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", "production");

  const [{ errorHandler: handler }, errors] = await Promise.all([
    import("../../src/middleware/errorHandler.js"),
    import("../../src/errors/AppError.js"),
  ]);

  return { handler, errors };
}

describe("errorHandler in production", () => {
  afterEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
  });

  it("replaces an unexpected error's message, which may name internals", async () => {
    const { handler: productionHandler } = await loadProductionHandler();

    const response = fakeResponse();
    productionHandler(
      new Error('relation "food_entries" does not exist at character 15'),
      {} as Request,
      response as unknown as Response,
      vi.fn() as unknown as NextFunction,
    );

    expect(response.statusCode).toBe(500);
    expect(envelopeOf(response).error.message).toBe(
      "Something went wrong on our end. Please try again.",
    );
    expect(envelopeOf(response).error.message).not.toContain("food_entries");
  });

  it("still shows an AppError's message, which is written to be read", async () => {
    const { handler: productionHandler, errors } = await loadProductionHandler();

    const response = fakeResponse();
    productionHandler(
      new errors.GoalOverlapError(),
      {} as Request,
      response as unknown as Response,
      vi.fn() as unknown as NextFunction,
    );

    // The replacement is only for errors nobody wrote for a user. Blanking
    // deliberate messages too would make every 4xx say "something went wrong".
    expect(envelopeOf(response).error.message).toContain("overlaps");
  });
});

describe("notFoundHandler", () => {
  it("names the method and path that matched nothing", () => {
    const next = vi.fn();

    notFoundHandler(
      { method: "POST", path: "/api/v1/entries" } as Request,
      fakeResponse() as unknown as Response,
      next as unknown as NextFunction,
    );

    const error = next.mock.calls[0]?.[0] as AppError;
    expect(error).toBeInstanceOf(AppError);
    expect(error.code).toBe("NOT_FOUND");
    // A typo'd path is the usual cause, so echoing it back is the fastest way
    // for the caller to spot `/entries` vs `/food-entries`.
    expect(error.message).toContain("POST /api/v1/entries");
  });
});
