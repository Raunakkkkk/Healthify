import {
  buildPage,
  pageOffset,
  type ChatMessageDto,
  type ChatStreamEvent,
  type ChatToolCall,
  type PaginationQuery,
  type Page,
} from "@healthify/shared";
import { logger } from "../config/logger.js";
import { getChatProvider } from "../ai/chat/index.js";
import { executeTool } from "../ai/chat/dispatcher.js";
import * as chatRepo from "../repositories/chatRepository.js";
import type { ChatMessageRow } from "../db/schema/index.js";
import type { UserId } from "../repositories/types.js";

/**
 * One conversational turn, and the transcript it leaves behind.
 *
 * The provider decides *what* to say and *which* tools to call. This module
 * owns everything around that: what history the model is given, that the user's
 * message is durable before any model runs, and that the assistant's reply plus
 * every action it took are persisted together.
 */

/**
 * How much conversation the model sees.
 *
 * Bounded because an unbounded transcript grows the cost and latency of every
 * subsequent turn without bound, and because the tools mean the model does not
 * need history to answer questions about data — it looks that up. History is
 * for conversational reference ("make that three instead of two"), which is
 * short-range.
 */
const HISTORY_TURNS = 10;

export async function listHistory(
  userId: UserId,
  query: PaginationQuery,
): Promise<Page<ChatMessageDto>> {
  const [rows, total] = await Promise.all([
    chatRepo.listMessages(userId, query.pageSize, pageOffset(query)),
    chatRepo.countMessages(userId),
  ]);

  return buildPage(rows.map(toChatMessageDto), total, query);
}

export function toChatMessageDto(row: ChatMessageRow): ChatMessageDto {
  const metadata = row.metadata as { toolCalls?: unknown };

  return {
    id: row.id,
    role: row.role,
    content: row.content,
    toolCalls: Array.isArray(metadata.toolCalls) ? (metadata.toolCalls as ChatToolCall[]) : [],
    createdAt: row.createdAt.toISOString(),
  };
}

export interface ChatTurnOptions {
  userId: UserId;
  message: string;
  timeZone: string;
  /** Emits an SSE event. Returns false if the client has gone away. */
  emit: (event: ChatStreamEvent) => boolean;
}

/**
 * Runs a turn, streaming as it goes.
 *
 * The user's message is persisted *before* the provider runs. If the model
 * fails, times out, or the browser is closed mid-turn, what the user typed is
 * still in their history — losing it would be the most annoying possible
 * failure, because it is the one thing they cannot reproduce by retrying.
 */
export async function runChatTurn(options: ChatTurnOptions): Promise<void> {
  const { userId, message, timeZone, emit } = options;

  await chatRepo.insertMessage(userId, { role: "USER", content: message });

  const priorRows = await chatRepo.listMessages(userId, HISTORY_TURNS + 1, 0);
  // Newest-first from the repository, and the message just inserted is at the
  // front — drop it (the provider takes it separately) and put the rest in
  // chronological order, which is how a model reads a conversation.
  const history = priorRows
    .slice(1)
    .reverse()
    .map((row) => ({ role: row.role, content: row.content }));

  const provider = getChatProvider();
  const toolCalls: ChatToolCall[] = [];

  try {
    const result = await provider.respond(
      { history, message, context: { userId, timeZone } },
      // The dispatcher, with the user's scope closed over. The provider is
      // handed the ability to run tools, never the ability to choose whose data
      // they run against.
      (name, args) => executeTool({ userId, timeZone }, name, args),
      {
        onToken: (text) => emit({ type: "token", text }),
        onStatus: (stage) => emit({ type: "status", stage }),
        onToolCall: (name, args) => emit({ type: "tool_call", name, arguments: args }),
        onToolResult: (name, ok, summary) => emit({ type: "tool_result", name, ok, summary }),
      },
    );

    toolCalls.push(...result.toolCalls);

    const saved = await chatRepo.insertMessage(userId, {
      role: "ASSISTANT",
      content: result.content,
      metadata: { toolCalls, provider: provider.name },
    });

    emit({ type: "done", message: toChatMessageDto(saved) });
  } catch (error) {
    logger.error({ err: error }, "Chat turn failed");

    // The transcript records the failure rather than ending on the user's
    // unanswered message, so reloading does not show a conversation that
    // appears to have been ignored.
    const saved = await chatRepo.insertMessage(userId, {
      role: "ASSISTANT",
      content: "Something went wrong while answering that. Please try again.",
      metadata: { toolCalls, failed: true },
    });

    // `INTERNAL_ERROR`, not `AI_UNAVAILABLE`. Anything in the turn can land
    // here — a tool bug, a failed write, a malformed model reply — and naming
    // the provider blames a component that may be working perfectly. The
    // client renders the message and ignores the code, so the code exists for
    // whoever reads the logs, which is exactly who is misled by a wrong one.
    emit({
      type: "error",
      code: "INTERNAL_ERROR",
      message: "Something went wrong while answering that. Please try again.",
    });
    emit({ type: "done", message: toChatMessageDto(saved) });
  }
}
