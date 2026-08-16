import { z } from "./zod.js";
import type { ChatRole } from "./nutrition.js";

/**
 * The chat contract.
 *
 * Chat is a second way to reach the same application, not a second
 * application. Every tool the assistant can call maps onto a service the REST
 * layer already uses, with the same validation and the same ownership scoping —
 * so "log 2 eggs" and a POST to `/food-entries` cannot diverge in what they
 * accept or who they let touch what.
 */

export const MAX_CHAT_MESSAGE_LENGTH = 2000;

export const chatRequestSchema = z
  .object({
    message: z
      .string()
      .trim()
      .min(1, "Type a message first")
      .max(MAX_CHAT_MESSAGE_LENGTH, "That message is too long"),
    /**
     * The user's zone, so "today" and "this week" mean what their clock says.
     * Optional; the server falls back to APP_TIMEZONE, never to UTC.
     */
    tz: z.string().trim().min(1).max(64).optional(),
  })
  .strict();

export type ChatRequest = z.output<typeof chatRequestSchema>;

/**
 * What the assistant is allowed to do.
 *
 * Deliberately a closed set. An assistant that can call anything is an
 * assistant whose blast radius is the whole API; these six cover the tasks the
 * assignment asks for and nothing else. Note the absence of anything that
 * touches another user, deletes a goal, or reads raw database rows.
 */
export const CHAT_TOOLS = [
  "create_food_entry",
  "list_food_entries",
  "delete_food_entry",
  "get_active_goal",
  "update_goal",
  "get_weekly_summary",
] as const;

export type ChatToolName = (typeof CHAT_TOOLS)[number];

export function isChatToolName(value: string): value is ChatToolName {
  return (CHAT_TOOLS as readonly string[]).includes(value);
}

/** One tool invocation, recorded so the UI can re-render action cards on reload. */
export interface ChatToolCall {
  name: string;
  /** Arguments as the model supplied them, before validation. */
  arguments: Record<string, unknown>;
  /** A short human-readable outcome, e.g. "Logged 2 eggs (140 kcal)". */
  summary: string;
  ok: boolean;
}

export interface ChatMessageDto {
  id: string;
  role: ChatRole;
  content: string;
  toolCalls: ChatToolCall[];
  createdAt: string;
}

/**
 * Server-sent events for a single turn.
 *
 * A discriminated union rather than untyped JSON blobs, because the client has
 * to branch on these and a typo in an event name would otherwise fail silently
 * as "nothing rendered".
 */
/**
 * What the turn is doing right now.
 *
 * A model call takes seconds and produces nothing observable until it finishes,
 * so without this the panel shows an animated ellipsis for the whole wait and
 * the user cannot tell a slow answer from a hung one. Naming the phase costs
 * one event and turns dead time into progress.
 *
 * The stages are the real phases of the loop, not a decorative sequence: the
 * server emits one only when it genuinely enters that phase, so a turn with no
 * tool calls never claims to be reading data.
 */
export const CHAT_STAGES = ["understanding", "acting", "composing"] as const;
export type ChatStage = (typeof CHAT_STAGES)[number];

/** Wording lives with the type, so the client cannot drift from the contract. */
export const CHAT_STAGE_LABELS: Record<ChatStage, string> = {
  understanding: "Understanding your question",
  acting: "Looking up your data",
  composing: "Writing the answer",
};

export type ChatStreamEvent =
  /** A chunk of the assistant's prose. Many of these per turn. */
  | { type: "token"; text: string }
  /** Which phase the turn has reached. Purely informational. */
  | { type: "status"; stage: ChatStage }
  /** The assistant decided to act. Emitted before the tool runs. */
  | { type: "tool_call"; name: string; arguments: Record<string, unknown> }
  /** How that action went. */
  | { type: "tool_result"; name: string; ok: boolean; summary: string }
  /** The turn finished. Carries the persisted message so the client can reconcile. */
  | { type: "done"; message: ChatMessageDto }
  /** The turn failed. The stream always ends with `done` or `error`, never silence. */
  | { type: "error"; code: string; message: string };
