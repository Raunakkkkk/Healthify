import type { ChatMessageDto, ChatStreamEvent, Page } from "@healthify/shared";
import { api, ApiError, getAuthToken } from "@/lib/api-client";

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "/api/v1";

export const chatApi = {
  history: (pageSize = 50) =>
    api.get<Page<ChatMessageDto>>("/ai/chat/history", { searchParams: { pageSize } }),
};

/**
 * Streams one turn.
 *
 * `fetch` rather than `EventSource`, for two reasons that rule it out: this is
 * a POST with a body, and `EventSource` can only issue a GET; and it cannot set
 * an `Authorization` header, which would force the token into the query string
 * where it would end up in server logs and browser history.
 *
 * So the SSE framing is parsed by hand. It is a small format — events separated
 * by a blank line, payload on `data:` lines — and doing it here keeps the token
 * in a header where it belongs.
 */
export async function streamChat(
  message: string,
  onEvent: (event: ChatStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const token = getAuthToken();

  const response = await fetch(`${BASE_URL}/ai/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token === null ? {} : { Authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify({
      message,
      // The browser's own zone, so "today" means the user's today.
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
    ...(signal === undefined ? {} : { signal }),
  });

  if (!response.ok) {
    // A failure before the stream opens is an ordinary error response, so it is
    // read as one rather than parsed as events.
    let message = `Request failed with status ${response.status}.`;
    let code: ApiError["code"] = "INTERNAL_ERROR";
    try {
      const body = (await response.json()) as { error?: { code?: string; message?: string } };
      if (body.error?.message !== undefined) message = body.error.message;
      if (body.error?.code !== undefined) code = body.error.code as ApiError["code"];
    } catch {
      /* keep the status-based message */
    }
    throw new ApiError({ status: response.status, code, message });
  }

  if (response.body === null) {
    throw new ApiError({
      status: 0,
      code: "NETWORK_ERROR",
      message: "The server sent no response body.",
    });
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });

    // Events are separated by a blank line. A chunk can split one anywhere, so
    // the tail stays in the buffer until its terminator arrives.
    let boundary = buffer.indexOf("\n\n");
    while (boundary !== -1) {
      const raw = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);

      const payload = raw
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n");

      if (payload !== "") {
        try {
          onEvent(JSON.parse(payload) as ChatStreamEvent);
        } catch {
          // A malformed frame must not kill a turn that is otherwise working.
          console.warn("Discarded an unparseable chat event");
        }
      }

      boundary = buffer.indexOf("\n\n");
    }
  }
}
