import { GoogleGenAI, type Content, type FunctionCall, type Part } from "@google/genai";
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
      abortSignal: controller.signal,
    };

    try {
      for (let iteration = 0; iteration < MAX_ITERATIONS; iteration += 1) {
        const isFinalIteration = iteration === MAX_ITERATIONS - 1;

        const response = await this.client.models.generateContent({
          model: this.model,
          contents,
          config,
        });

        const calls = response.functionCalls ?? [];

        if (calls.length === 0) {
          const text = response.text ?? "";
          // Streamed as one chunk. A token-by-token stream would need the
          // streaming endpoint interleaved with tool calls, which buys a
          // cosmetic improvement for a large amount of state; the tool-call
          // events already give the user progress to watch.
          if (text !== "") callbacks.onToken(text);
          return { content: text, toolCalls };
        }

        // Record the model's turn before the results, or the transcript sent
        // back on the next iteration would not explain where they came from.
        contents.push({
          role: "model",
          parts: calls.map((call) => ({ functionCall: call })),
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

          const final = await this.client.models.generateContent({
            model: this.model,
            contents,
            config: { ...config, tools: [] },
          });

          const text = final.text ?? "";
          if (text !== "") callbacks.onToken(text);
          return { content: text, toolCalls };
        }
      }

      /* c8 ignore next 2 -- unreachable: the final iteration always returns */
      return { content: "", toolCalls };
    } finally {
      clearTimeout(timer);
    }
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
