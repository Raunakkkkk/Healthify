import { useCallback, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ChatMessageDto, ChatStage, ChatToolCall } from "@healthify/shared";
import { chatApi, streamChat } from "@/api/chat";
import { queryKeys } from "./queryKeys";
import { describeError } from "@/lib/errors";

/**
 * Past messages are server state and belong in the cache.
 *
 * The turn currently streaming is not: it exists only while it is being
 * received, it is not addressable, and refetching it is meaningless. Putting it
 * in the query cache would mean writing to the cache on every token. So it
 * lives in component state until the `done` event, at which point the history
 * query is invalidated and the finished message arrives through the normal
 * path.
 */
export function useChatHistory() {
  return useQuery({
    queryKey: queryKeys.chat.history,
    // The API returns newest-first for pagination; a transcript reads oldest-first.
    queryFn: async () => (await chatApi.history()).items.slice().reverse(),
  });
}

/** A turn in flight, rendered optimistically beneath the persisted history. */
export interface PendingTurn {
  userMessage: string;
  assistantText: string;
  toolCalls: ChatToolCall[];
  /** What the server says it is doing, until the first token replaces it. */
  stage: ChatStage | null;
}

export function useSendMessage() {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<PendingTurn | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const send = useCallback(
    async (message: string) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setError(null);
      // Seeded with the first stage rather than null, so the panel says
      // something in the gap before the server's own first event arrives.
      setPending({
        userMessage: message,
        assistantText: "",
        toolCalls: [],
        stage: "understanding",
      });

      // Set when the model acts, so tool effects are only flushed if something
      // actually changed — a pure question should not invalidate the dashboard.
      let mutatedData = false;

      try {
        await streamChat(
          message,
          (event) => {
            switch (event.type) {
              case "token":
                // Prose replaces the stage line: once there are words on
                // screen, "writing the answer" is redundant with the answer.
                setPending((prev) =>
                  prev === null
                    ? prev
                    : { ...prev, assistantText: prev.assistantText + event.text, stage: null },
                );
                break;

              case "status":
                setPending((prev) => (prev === null ? prev : { ...prev, stage: event.stage }));
                break;

              case "tool_call":
                setPending((prev) =>
                  prev === null
                    ? prev
                    : {
                        ...prev,
                        toolCalls: [
                          ...prev.toolCalls,
                          { name: event.name, arguments: event.arguments, summary: "…", ok: true },
                        ],
                      },
                );
                break;

              case "tool_result": {
                if (MUTATING_TOOLS.has(event.name) && event.ok) mutatedData = true;

                setPending((prev) => {
                  if (prev === null) return prev;
                  const toolCalls = [...prev.toolCalls];
                  // Fill in the most recent call of this name that is still
                  // awaiting its result.
                  for (let index = toolCalls.length - 1; index >= 0; index -= 1) {
                    const candidate = toolCalls[index];
                    if (
                      candidate !== undefined &&
                      candidate.name === event.name &&
                      candidate.summary === "…"
                    ) {
                      toolCalls[index] = { ...candidate, summary: event.summary, ok: event.ok };
                      break;
                    }
                  }
                  return { ...prev, toolCalls };
                });
                break;
              }

              case "error":
                setError(event.message);
                break;

              case "done":
                setPending(null);
                void queryClient.invalidateQueries({ queryKey: queryKeys.chat.all });
                break;
            }
          },
          controller.signal,
        );
      } catch (cause) {
        if (cause instanceof DOMException && cause.name === "AbortError") return;
        setError(describeError(cause));
        setPending(null);
      } finally {
        // The same keys the entry form invalidates, so a meal logged by chat
        // updates the dashboard and reports exactly as one logged by the form.
        // Chat is a second way into the application, not a second application.
        if (mutatedData) {
          void queryClient.invalidateQueries({ queryKey: queryKeys.entries.all });
          void queryClient.invalidateQueries({ queryKey: queryKeys.reports.all });
          void queryClient.invalidateQueries({ queryKey: queryKeys.goals.all });
        }
      }
    },
    [queryClient],
  );

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    setPending(null);
  }, []);

  return { send, cancel, pending, error, isStreaming: pending !== null };
}

/** Tools that change stored data, and so require the rest of the UI to refresh. */
const MUTATING_TOOLS = new Set(["create_food_entry", "delete_food_entry", "update_goal"]);

export type { ChatMessageDto };
