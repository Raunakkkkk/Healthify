import type { ChatStage, ChatToolCall } from "@healthify/shared";
import type { DispatchContext, ToolResult } from "./dispatcher.js";

/**
 * The chat provider contract.
 *
 * A provider drives the conversation: it decides when to call a tool, calls the
 * dispatcher it is handed, and produces prose. It never touches the database
 * and never learns who the user is — `DispatchContext` carries the scoping, and
 * the provider only passes it through.
 *
 * Tool *execution* is injected rather than imported so a provider cannot reach
 * past the dispatcher, and so tests can drive a provider with a stub executor.
 */
export type ToolExecutor = (name: string, args: unknown) => Promise<ToolResult>;

export interface ChatTurnInput {
  /** Prior turns, oldest first, already trimmed to a sensible window. */
  history: Array<{ role: "USER" | "ASSISTANT"; content: string }>;
  message: string;
  context: DispatchContext;
}

export interface ChatTurnCallbacks {
  /** A chunk of prose. Called many times per turn. */
  onToken: (text: string) => void;
  /** Which phase the turn has reached, so the UI can say what it is waiting on. */
  onStatus: (stage: ChatStage) => void;
  /** Before a tool runs, so the UI can show the action starting. */
  onToolCall: (name: string, args: Record<string, unknown>) => void;
  /** After it runs. */
  onToolResult: (name: string, ok: boolean, summary: string) => void;
}

export interface ChatTurnResult {
  /** The assistant's final prose. */
  content: string;
  /** Everything it did, for the transcript and for re-rendering on reload. */
  toolCalls: ChatToolCall[];
}

export interface ChatProvider {
  readonly name: "mock" | "gemini";
  respond(
    input: ChatTurnInput,
    execute: ToolExecutor,
    callbacks: ChatTurnCallbacks,
  ): Promise<ChatTurnResult>;
}
