import {
  GoogleGenAI,
  type Content,
  type FunctionCall,
  type GenerateContentConfig,
  type Part,
} from "@google/genai";
import type { ChatToolCall } from "@healthify/shared";
import { logger } from "../../config/logger.js";
import { todayIn } from "../../lib/requestTime.js";
import { buildChatSystemPrompt } from "./prompt.js";
import { CHAT_TOOL_DEFINITIONS } from "./tools.js";
import type {
  ChatProvider,
  ChatTurnCallbacks,
  ChatTurnInput,
  ChatTurnResult,
  ToolExecutor,
} from "./types.js";

/**
 * The agent loop.
 *
 * Deliberately hand-written rather than delegated to a framework. The previous
 * implementation used LangGraph over Ollama; the graph was a hundred lines of
 * indirection around what is, in substance, this:
 *
 *   ask the model → did it call tools? → run them → give it the results → ask again
 *
 * Owning the loop means the termination condition, the iteration cap and the
 * error handling are all visible in one place and testable, rather than being
 * properties of a dependency.
 *
 * **The cap is the important part.** A model that keeps calling tools without
 * concluding would otherwise run until something else stopped it — a timeout,
 * a bill, or nothing at all. Six iterations is comfortably more than any real
 * request needs (log a meal, check the goal, summarise: three) and bounds the
 * worst case. Hitting it is not an error; the model is told it has run out of
 * steps and asked to answer with what it has.
 */

const MAX_ITERATIONS = 6;
const TURN_TIMEOUT_MS = 60_000;

export class GeminiChatProvider implements ChatProvider {
  readonly name = "gemini" as const;

  private readonly client: GoogleGenAI;
  private readonly model: string;

  constructor(apiKey: string, model: string) {
    this.client = new GoogleGenAI({ apiKey });
    this.model = model;
  }

  async respond(
    input: ChatTurnInput,
    execute: ToolExecutor,
    callbacks: ChatTurnCallbacks,
  ): Promise<ChatTurnResult> {
    const contents: Content[] = [
      ...input.history.map((turn) => ({
        role: turn.role === "USER" ? "user" : "model",
        parts: [{ text: turn.content }],
      })),
      { role: "user", parts: [{ text: input.message }] },
    ];

    const toolCalls: ChatToolCall[] = [];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TURN_TIMEOUT_MS);

    const config = {
      systemInstruction: buildChatSystemPrompt(
        todayIn(input.context.timeZone),
        input.context.timeZone,
      ),
      tools: [
        {
          functionDeclarations: CHAT_TOOL_DEFINITIONS.map((tool) => ({
            name: tool.name,
            description: tool.description,
            parametersJsonSchema: tool.parameters,
          })),
        },
      ],
      temperature: 0.3,
      /*
        Thinking off.

        It earns its cost when one call has to reason its way to an answer.
        Here the reasoning is the loop: the model picks a tool, the tool
        returns facts, and the model reports them. Left on it spent a few
        hundred tokens deliberating before each of those steps — tokens the
        user waits through and never sees.

        Measured end-to-end the difference was inside the noise: this API
        varies by more than a factor of two between identical calls, so the
        honest claim is fewer tokens and one less thing to wait on, not a
        number.
      */
      thinkingConfig: { thinkingBudget: 0 },
      abortSignal: controller.signal,
    };

    try {
      for (let iteration = 0; iteration < MAX_ITERATIONS; iteration += 1) {
        const isFinalIteration = iteration === MAX_ITERATIONS - 1;

        // `composing` from the second iteration on: the first call is the model
        // reading the question, every later one is it writing an answer around
        // results it already has.
        callbacks.onStatus(iteration === 0 ? "understanding" : "composing");

        const { text, calls, modelParts } = await this.stream(contents, config, callbacks);

        if (calls.length === 0) {
          return { content: text, toolCalls };
        }

        callbacks.onStatus("acting");

        // Record the model's turn (preserving thought signatures/parts) before
        // the results, or the transcript sent back on the next iteration would
        // not explain where they came from.
        contents.push({
          role: "model",
          parts: modelParts.length > 0 ? modelParts : calls.map((call) => ({ functionCall: call })),
        });

        const responseParts: Part[] = [];
        for (const call of calls) {
          const result = await this.runOne(call, execute, callbacks, toolCalls);
          responseParts.push(result);
        }

        contents.push({ role: "user", parts: responseParts });

        if (isFinalIteration) {
          // Out of steps. Rather than returning nothing, tell the model so and
          // let it answer from what it has already gathered.
          logger.warn({ iterations: MAX_ITERATIONS }, "Chat turn hit the iteration cap");
          contents.push({
            role: "user",
            parts: [
              {
                text: "You have run out of tool-calling steps. Answer the user now using only what you already have, and say plainly if something is missing.",
              },
            ],
          });

          callbacks.onStatus("composing");
          const final = await this.stream(contents, { ...config, tools: [] }, callbacks);
          return { content: final.text, toolCalls };
        }
      }

      /* c8 ignore next 2 -- unreachable: the final iteration always returns */
      return { content: "", toolCalls };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * One model call, consumed as a stream.
   *
   * Streaming rather than `generateContent` so prose reaches the user as it is
   * written instead of arriving whole after several seconds. The saving is real
   * but bounded: a call that ends in a tool request emits nothing until the
   * model has decided, so the status events — not this — are what cover the
   * first wait.
   *
   * Parts are accumulated across chunks rather than taken from the last one.
   * The `thoughtSignature` that Gemini attaches to a function call arrives on
   * the chunk that carries the call, and dropping it degrades multi-step tool
   * use in ways that show up as the model repeating work it already did.
   */
  private async stream(
    contents: Content[],
    config: GenerateContentConfig,
    callbacks: ChatTurnCallbacks,
  ): Promise<{ text: string; calls: FunctionCall[]; modelParts: Part[] }> {
    const stream = await this.client.models.generateContentStream({
      model: this.model,
      contents,
      config,
    });

    let text = "";
    const calls: FunctionCall[] = [];
    const modelParts: Part[] = [];

    for await (const chunk of stream) {
      for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
        modelParts.push(part);
      }

      for (const call of chunk.functionCalls ?? []) {
        calls.push(call);
      }

      // `chunk.text` warns and returns only the text parts when a chunk also
      // carries a function call, so it is read only when there is no call to
      // be confused with.
      if ((chunk.functionCalls ?? []).length === 0) {
        const piece = chunk.text ?? "";
        if (piece !== "") {
          text += piece;
          callbacks.onToken(piece);
        }
      }
    }

    return { text, calls, modelParts };
  }

  private async runOne(
    call: FunctionCall,
    execute: ToolExecutor,
    callbacks: ChatTurnCallbacks,
    toolCalls: ChatToolCall[],
  ): Promise<Part> {
    const name = call.name ?? "";
    const args = (call.args ?? {}) as Record<string, unknown>;

    callbacks.onToolCall(name, args);

    // `execute` is the dispatcher, which converts every failure into a result
    // the model can read. Nothing here throws, so one bad tool call cannot end
    // the turn.
    const result = await execute(name, args);

    callbacks.onToolResult(name, result.ok, result.summary);
    toolCalls.push({ name, arguments: args, summary: result.summary, ok: result.ok });

    return {
      functionResponse: {
        name,
        response: result.ok
          ? (result.data as Record<string, unknown>)
          : { error: (result.data as { error?: string }).error ?? result.summary },
      },
    };
  }
}
