import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatStreamEvent } from "@healthify/shared";
import { API_PREFIX, createApp } from "../../src/app.js";
import { closeDatabase } from "../../src/db/client.js";
import { asUserId } from "../../src/repositories/types.js";
import { closeTestDb } from "./helpers.js";

/**
 * What the assistant does when the model fails.
 *
 * The comment on this path says the transcript "records the failure rather than
 * ending on the user's unanswered message, so reloading does not show a
 * conversation that appears to have been ignored". That is a real promise about
 * durability, and nothing had ever exercised it — the mock provider does not
 * fail, so the whole `catch` block was unreached in every suite.
 *
 * The failure mode it guards against is quiet: the user's message is persisted
 * first, so a provider crash leaves a transcript ending on *their* line. On the
 * next page load it reads as though the assistant simply ignored them, with no
 * indication that anything went wrong.
 */

const app = createApp();

async function registerActor(): Promise<{ token: string; userId: string }> {
  const response = await request(app)
    .post(`${API_PREFIX}/auth/register`)
    .send({
      name: "Chat Failure User",
      email: `chat-fail-${Date.now()}-${Math.floor(performance.now())}@example.com`,
      password: "correct horse battery",
    });

  expect(response.status).toBe(201);
  return { token: response.body.token, userId: response.body.user.id };
}

/** Loads the service with a provider that always throws. */
async function loadServiceWithFailingProvider(failure: unknown) {
  vi.resetModules();

  vi.doMock("../../src/ai/chat/index.js", () => ({
    getChatProvider: () => ({
      name: "mock" as const,
      respond: () => Promise.reject(failure),
    }),
  }));

  return import("../../src/services/chatService.js");
}

afterEach(() => {
  vi.resetModules();
  vi.doUnmock("../../src/ai/chat/index.js");
});

async function runFailingTurn(failure: unknown = new Error("provider exploded")) {
  const actor = await registerActor();
  const service = await loadServiceWithFailingProvider(failure);

  const events: ChatStreamEvent[] = [];
  await service.runChatTurn({
    userId: asUserId(actor.userId),
    message: "log two eggs",
    timeZone: "Asia/Kolkata",
    emit: (event) => {
      events.push(event);
      return true;
    },
  });

  const history = await service.listHistory(asUserId(actor.userId), { page: 1, pageSize: 20 });

  return { actor, events, service, history };
}

describe("a chat turn whose provider fails", () => {
  it("resolves rather than throwing out of the route", async () => {
    // The route has already sent SSE headers by this point, so an exception
    // escaping here cannot become an error response — it would abort the
    // connection with no explanation at all.
    await expect(runFailingTurn()).resolves.toBeDefined();
  });

  it("keeps the user's message, which is the one thing they cannot retype", async () => {
    const { history } = await runFailingTurn();

    const user = history.items.find((message) => message.role === "USER");
    expect(user?.content).toBe("log two eggs");
  });

  it("answers in the transcript instead of leaving the turn hanging", async () => {
    const { history } = await runFailingTurn();

    // Newest first from the repository. The last thing said must be the
    // assistant's, not the user's.
    expect(history.items[0]?.role).toBe("ASSISTANT");
    expect(history.items[0]?.content).toMatch(/something went wrong/i);
    expect(history.items).toHaveLength(2);
  });

  it("tells the client, and still closes the stream cleanly", async () => {
    const { events } = await runFailingTurn();

    const error = events.find((event) => event.type === "error");
    expect(error).toBeDefined();
    // A turn that emits `error` and never `done` leaves the client's spinner
    // running forever, because `done` is what clears the in-flight state.
    expect(events.at(-1)?.type).toBe("done");
  });

  it("blames the turn, not the provider, for a failure that could be anything", async () => {
    const { events } = await runFailingTurn();

    const error = events.find((event) => event.type === "error");
    // `AI_UNAVAILABLE` would name a component that may be working perfectly —
    // a tool bug or a failed write lands in the same handler.
    expect(error).toMatchObject({ code: "INTERNAL_ERROR" });
  });

  it("survives a provider that rejects with something that is not an Error", async () => {
    const { history, events } = await runFailingTurn("upstream said no");

    expect(history.items[0]?.role).toBe("ASSISTANT");
    expect(events.at(-1)?.type).toBe("done");
  });
});

afterEach(async () => {
  await closeDatabase();
  await closeTestDb();
});
