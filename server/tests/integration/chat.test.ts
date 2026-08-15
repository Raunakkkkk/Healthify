import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CHAT_TOOLS } from "@healthify/shared";
import { API_PREFIX, createApp } from "../../src/app.js";
import { closeDatabase } from "../../src/db/client.js";
import { executeTool } from "../../src/ai/chat/dispatcher.js";
import { asUserId } from "../../src/repositories/types.js";
import { closeTestDb } from "./helpers.js";

/**
 * The chat agent, against a real Postgres.
 *
 * The dispatcher is exercised directly — it takes a tool name and a bag of
 * arguments and has no SDK import, so the entire tool surface is testable
 * without a network call or an API key. That is the reason the loop and the
 * tool execution are separate modules.
 *
 * The route tests then drive the whole turn through the offline mock provider,
 * which calls these same tools through this same dispatcher.
 */
const app = createApp();

interface Actor {
  token: string;
  userId: string;
}

let counter = 0;

async function registerActor(): Promise<Actor> {
  counter += 1;
  const response = await request(app)
    .post(`${API_PREFIX}/auth/register`)
    .send({
      name: "Chat Test User",
      email: `chat-test-${counter}-${Date.now()}@example.com`,
      password: "correct horse battery",
    });

  expect(response.status).toBe(201);
  return { token: response.body.token, userId: response.body.user.id };
}

const TZ = "Asia/Kolkata";

function ctx(actor: Actor) {
  return { userId: asUserId(actor.userId), timeZone: TZ };
}

/**
 * Drives a full turn and collects the SSE events it produced.
 *
 * Over a real socket rather than through supertest: superagent has no parser
 * for `text/event-stream` and discards the body, so `response.text` is empty.
 * Listening on an ephemeral port and reading the stream with `fetch` is also
 * the more faithful test — SSE is a streaming protocol, and asserting on it
 * through a buffering client would prove less than it appears to.
 */
async function chat(actor: Actor, message: string) {
  const response = await fetch(`${baseUrl}${API_PREFIX}/ai/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${actor.token}`,
    },
    body: JSON.stringify({ message, tz: TZ }),
  });

  const raw = await response.text();

  const events = raw
    .split("\n\n")
    .map((block) => block.trim())
    .filter((block) => block.startsWith("data:"))
    .map((block) => JSON.parse(block.slice(5).trim()) as { type: string });

  return { status: response.status, events };
}

const eventsOfType = <T extends string>(events: Array<{ type: string }>, type: T) =>
  events.filter((event) => event.type === type);

let alice: Actor;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  // Port 0 asks the OS for a free one, so the suite cannot collide with a dev
  // server or with a parallel run.
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;

  alice = await registerActor();
}, 60_000);

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await closeDatabase();
  await closeTestDb();
});

describe("the dispatcher routes tools to services", () => {
  it("creates an entry through the same service the REST route uses", async () => {
    const actor = await registerActor();

    const result = await executeTool(ctx(actor), "create_food_entry", {
      foodName: "Boiled egg",
      mealType: "BREAKFAST",
      quantity: 2,
      unit: "piece",
      calories: 156,
    });

    expect(result.ok).toBe(true);
    expect(result.summary).toContain("Boiled egg");

    // Visible over HTTP, which proves it went through the real service and not
    // some parallel path.
    const list = await request(app)
      .get(`${API_PREFIX}/food-entries`)
      .set("Authorization", `Bearer ${actor.token}`);

    expect(list.body.total).toBe(1);
    expect(list.body.items[0].foodName).toBe("Boiled egg");
  });

  it("marks chat-created entries with source=CHAT", async () => {
    const actor = await registerActor();
    await executeTool(ctx(actor), "create_food_entry", {
      foodName: "Roti",
      mealType: "DINNER",
      quantity: 2,
      unit: "piece",
      calories: 208,
    });

    const list = await request(app)
      .get(`${API_PREFIX}/food-entries`)
      .set("Authorization", `Bearer ${actor.token}`);

    // Provenance comes from the calling code path, never from the model.
    expect(list.body.items[0].source).toBe("CHAT");
  });

  it("lists entries", async () => {
    const actor = await registerActor();
    await executeTool(ctx(actor), "create_food_entry", {
      foodName: "Banana",
      mealType: "SNACK",
      quantity: 1,
      unit: "piece",
      calories: 105,
    });

    const result = await executeTool(ctx(actor), "list_food_entries", {});
    const data = result.data as { total: number; entries: Array<{ foodName: string }> };

    expect(result.ok).toBe(true);
    expect(data.total).toBe(1);
    expect(data.entries[0]?.foodName).toBe("Banana");
  });

  it("deletes an entry by id", async () => {
    const actor = await registerActor();
    await executeTool(ctx(actor), "create_food_entry", {
      foodName: "Apple",
      mealType: "SNACK",
      quantity: 1,
      unit: "piece",
      calories: 95,
    });

    const listed = await executeTool(ctx(actor), "list_food_entries", {});
    const id = (listed.data as { entries: Array<{ id: string }> }).entries[0]?.id ?? "";

    const deleted = await executeTool(ctx(actor), "delete_food_entry", { id });
    expect(deleted.ok).toBe(true);

    const after = await executeTool(ctx(actor), "list_food_entries", {});
    expect((after.data as { total: number }).total).toBe(0);
  });

  it("reads the active goal, and reports honestly when there is none", async () => {
    const actor = await registerActor();

    const none = await executeTool(ctx(actor), "get_active_goal", {});
    expect(none.ok).toBe(true);
    expect((none.data as { hasGoal: boolean }).hasGoal).toBe(false);

    await request(app)
      .post(`${API_PREFIX}/goals`)
      .set("Authorization", `Bearer ${actor.token}`)
      .send({
        dailyCalories: 2000,
        proteinG: 120,
        carbsG: 220,
        fatG: 60,
        startDate: "2020-01-01",
        endDate: null,
      });

    const found = await executeTool(ctx(actor), "get_active_goal", {});
    expect((found.data as { hasGoal: boolean }).hasGoal).toBe(true);
    expect(found.summary).toContain("2000");
  });

  it("summarises a range", async () => {
    const actor = await registerActor();
    const result = await executeTool(ctx(actor), "get_weekly_summary", {});

    expect(result.ok).toBe(true);
    const data = result.data as { days: unknown[]; from: string; to: string };
    expect(data.days).toHaveLength(7);
  });

  it("covers every declared tool", async () => {
    // A tool declared to the model but unreachable in the dispatcher would fail
    // only at runtime, in front of a user.
    const actor = await registerActor();

    for (const name of CHAT_TOOLS) {
      const result = await executeTool(ctx(actor), name, {});
      // Some refuse for want of arguments; none may report "no such tool".
      expect(result.summary, name).not.toMatch(/no tool called/i);
    }
  });
});

describe("the dispatcher refuses rather than throws", () => {
  it("reports an unknown tool name and lists the real ones", async () => {
    // A hallucinated name is a normal event. The model needs to be able to
    // correct itself, so the refusal names what is actually available.
    const result = await executeTool(ctx(alice), "delete_all_entries", {});

    expect(result.ok).toBe(false);
    expect(result.summary).toContain("create_food_entry");
  });

  it("returns a correctable message when required arguments are missing", async () => {
    const result = await executeTool(ctx(alice), "create_food_entry", { foodName: "Toast" });

    expect(result.ok).toBe(false);
    // Field paths, so the model can fix the specific argument rather than guess.
    expect(result.summary).toMatch(/calories/);
  });

  it("applies the same value rules as the REST endpoint", async () => {
    // 5000 kcal is the shared ceiling. The tool input schema is derived from
    // the REST create schema, so this cannot drift.
    const result = await executeTool(ctx(alice), "create_food_entry", {
      foodName: "Impossible meal",
      mealType: "LUNCH",
      quantity: 1,
      unit: "plate",
      calories: 99_000,
    });

    expect(result.ok).toBe(false);
    expect(result.summary).toMatch(/calories/i);
  });

  it("rejects a micronutrient key outside the catalog", async () => {
    const result = await executeTool(ctx(alice), "create_food_entry", {
      foodName: "Salted nuts",
      mealType: "SNACK",
      quantity: 1,
      unit: "bowl",
      calories: 200,
      micronutrients: { sodium: 400 },
    });

    expect(result.ok).toBe(false);
  });

  it("refuses an empty goal update, exactly as the REST endpoint does", async () => {
    const result = await executeTool(ctx(alice), "update_goal", {});
    expect(result.ok).toBe(false);
  });

  it("refuses to update a goal that does not exist", async () => {
    const actor = await registerActor();
    const result = await executeTool(ctx(actor), "update_goal", { dailyCalories: 2500 });

    expect(result.ok).toBe(false);
    expect(result.summary).toMatch(/no active goal/i);
  });

  it("turns a service rule into a message the model can use", async () => {
    const result = await executeTool(ctx(alice), "delete_food_entry", {
      id: "00000000-0000-4000-8000-000000000000",
    });

    expect(result.ok).toBe(false);
    expect(result.summary).toMatch(/not found/i);
  });
});

describe("the dispatcher cannot reach another user's data", () => {
  it("will not delete an entry belonging to somebody else", async () => {
    // `userId` is not a tool parameter and no schema accepts one, so this is
    // the only way a cross-user attempt can even be expressed.
    const owner = await registerActor();
    const stranger = await registerActor();

    await executeTool(ctx(owner), "create_food_entry", {
      foodName: "Private meal",
      mealType: "LUNCH",
      quantity: 1,
      unit: "plate",
      calories: 500,
    });

    const listed = await executeTool(ctx(owner), "list_food_entries", {});
    const id = (listed.data as { entries: Array<{ id: string }> }).entries[0]?.id ?? "";

    const attempt = await executeTool(ctx(stranger), "delete_food_entry", { id });
    expect(attempt.ok).toBe(false);

    // Still there.
    const after = await executeTool(ctx(owner), "list_food_entries", {});
    expect((after.data as { total: number }).total).toBe(1);
  });

  it("never lists another user's entries", async () => {
    const owner = await registerActor();
    const stranger = await registerActor();

    await executeTool(ctx(owner), "create_food_entry", {
      foodName: "Owner's lunch",
      mealType: "LUNCH",
      quantity: 1,
      unit: "plate",
      calories: 500,
    });

    const result = await executeTool(ctx(stranger), "list_food_entries", {});
    expect((result.data as { total: number }).total).toBe(0);
  });
});

describe("the chat endpoint", () => {
  it("streams a turn and ends with done", async () => {
    const actor = await registerActor();
    const { status, events } = await chat(actor, "what did I eat today?");

    expect(status).toBe(200);
    // The stream always terminates with done or error, never silence.
    expect(events.at(-1)?.type).toBe("done");
    expect(eventsOfType(events, "token").length).toBeGreaterThan(0);
  });

  it("logs a meal end to end, through the real tools", async () => {
    // The mock provider calls the same dispatcher Gemini would, so this
    // exercises validation, persistence and provenance — only the thing
    // choosing the tool differs.
    const actor = await registerActor();
    const { events } = await chat(actor, "log 2 eggs");

    const calls = eventsOfType(events, "tool_call") as unknown as Array<{ name: string }>;
    expect(calls.map((call) => call.name)).toContain("create_food_entry");

    const list = await request(app)
      .get(`${API_PREFIX}/food-entries`)
      .set("Authorization", `Bearer ${actor.token}`);

    expect(list.body.total).toBe(1);
    expect(list.body.items[0].source).toBe("CHAT");
    expect(list.body.items[0].calories).toBe(156);
  });

  it("emits a result for every tool call", async () => {
    const actor = await registerActor();
    const { events } = await chat(actor, "log 2 eggs");

    // A call with no result would leave a spinner running forever in the UI.
    expect(eventsOfType(events, "tool_result")).toHaveLength(
      eventsOfType(events, "tool_call").length,
    );
  });

  it("persists both sides of the turn", async () => {
    const actor = await registerActor();
    await chat(actor, "what's my goal?");

    const history = await request(app)
      .get(`${API_PREFIX}/ai/chat/history`)
      .set("Authorization", `Bearer ${actor.token}`);

    expect(history.body.total).toBe(2);
    expect(history.body.items.map((m: { role: string }) => m.role).sort()).toEqual([
      "ASSISTANT",
      "USER",
    ]);
  });

  it("records tool calls on the persisted message, so reload re-renders them", async () => {
    const actor = await registerActor();
    await chat(actor, "log a banana");

    const history = await request(app)
      .get(`${API_PREFIX}/ai/chat/history`)
      .set("Authorization", `Bearer ${actor.token}`);

    const assistant = history.body.items.find((m: { role: string }) => m.role === "ASSISTANT");
    expect(assistant.toolCalls.length).toBeGreaterThan(0);
    expect(assistant.toolCalls[0].name).toBe("create_food_entry");
  });

  it("keeps one user's transcript out of another's", async () => {
    const actor = await registerActor();
    await chat(actor, "log 2 eggs");

    const stranger = await registerActor();
    const history = await request(app)
      .get(`${API_PREFIX}/ai/chat/history`)
      .set("Authorization", `Bearer ${stranger.token}`);

    expect(history.body.total).toBe(0);
  });

  it("rejects an empty message before starting a turn", async () => {
    const response = await request(app)
      .post(`${API_PREFIX}/ai/chat`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ message: "   " });

    expect(response.status).toBe(422);
  });

  it("rejects a message beyond the length cap", async () => {
    const response = await request(app)
      .post(`${API_PREFIX}/ai/chat`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ message: "a".repeat(2001) });

    expect(response.status).toBe(422);
  });

  it("requires authentication", async () => {
    const response = await request(app).post(`${API_PREFIX}/ai/chat`).send({ message: "hello" });
    expect(response.status).toBe(401);
  });

  it("keeps the user's message even when it cannot be answered", async () => {
    // Losing what someone typed is the most annoying possible failure: it is
    // the one thing they cannot reproduce by retrying.
    const actor = await registerActor();
    await chat(actor, "something the sample assistant will not understand at all");

    const history = await request(app)
      .get(`${API_PREFIX}/ai/chat/history`)
      .set("Authorization", `Bearer ${actor.token}`);

    const user = history.body.items.find((m: { role: string }) => m.role === "USER");
    expect(user.content).toContain("something the sample assistant");
  });
});
