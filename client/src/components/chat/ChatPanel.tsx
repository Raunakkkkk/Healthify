import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Send, Sparkles, X } from "lucide-react";
import {
  CHAT_STAGE_LABELS,
  MAX_CHAT_MESSAGE_LENGTH,
  type ChatMessageDto,
  type ChatStage,
} from "@healthify/shared";
import { useChatHistory, useSendMessage } from "@/features/useChat";
import { describeError } from "@/lib/errors";
import ToolCallCard from "./ToolCallCard";

interface Props {
  open: boolean;
  onClose: () => void;
}

const SUGGESTIONS = [
  "log 2 eggs",
  "what did I eat today?",
  "how did I do this week?",
  "what's my goal?",
];

export default function ChatPanel({ open, onClose }: Props) {
  const history = useChatHistory();
  const { send, pending, error, isStreaming } = useSendMessage();
  const [draft, setDraft] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Follows the conversation as it grows, including token by token. `auto`
  // when the OS asks for reduced motion — a smooth scroll on every streamed
  // token is exactly the repeated movement that setting exists to stop.
  useEffect(() => {
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    bottomRef.current?.scrollIntoView({ behavior: smooth ? "smooth" : "auto" });
  }, [history.data, pending]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Escape closes the panel — expected of anything that behaves like a dialog.
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const message = draft.trim();
    if (message === "" || isStreaming) return;
    setDraft("");
    void send(message);
  };

  const messages = history.data ?? [];
  const isEmpty = messages.length === 0 && pending === null;

  return (
    <div
      role="dialog"
      aria-label="Nutrition assistant"
      // Not modal: on a desktop the panel floats beside a page the user can
      // still read and scroll, and claiming otherwise would tell a screen
      // reader the rest of the document is inert when it is not.
      aria-modal="false"
      className="fixed inset-0 z-50 flex flex-col bg-background sm:inset-auto sm:bottom-24 sm:right-6 sm:h-[min(600px,calc(100dvh-8rem))] sm:w-[400px] sm:rounded-xl sm:border sm:shadow-2xl"
    >
      <header className="flex shrink-0 items-center justify-between border-b px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-semibold">Assistant</h2>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close assistant">
          <X className="h-4 w-4" />
        </Button>
      </header>

      {/*
        `role="log"` with a polite live region is what makes a streaming reply
        reachable without sight: new content is announced as it arrives, in
        order, without stealing focus from the input the user is still typing
        in. Without it the assistant answers silently and the only way to know
        it replied is to look.
      */}
      <div
        role="log"
        aria-live="polite"
        aria-relevant="additions text"
        className="flex-1 space-y-4 overflow-y-auto p-4"
      >
        {history.isPending ? (
          <div className="space-y-3">
            <Skeleton className="h-12 w-3/4" />
            <Skeleton className="ml-auto h-12 w-2/3" />
          </div>
        ) : history.isError ? (
          <p className="text-sm text-destructive">{describeError(history.error)}</p>
        ) : isEmpty ? (
          <div className="space-y-4 py-6 text-center">
            <p className="text-sm text-muted-foreground">
              Ask about your intake, or log a meal in plain language.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => void send(suggestion)}
                  className="rounded-full border px-3 py-1.5 text-xs transition-colors hover:bg-muted"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((message) => <Message key={message.id} message={message} />)
        )}

        {pending !== null && (
          <>
            <Bubble role="USER">{pending.userMessage}</Bubble>

            {pending.toolCalls.length > 0 && (
              <div className="space-y-1.5">
                {pending.toolCalls.map((call, index) => (
                  <ToolCallCard key={`${call.name}-${index}`} call={call} />
                ))}
              </div>
            )}

            {pending.assistantText === "" ? (
              <StageIndicator stage={pending.stage} />
            ) : (
              <Bubble role="ASSISTANT">{pending.assistantText}</Bubble>
            )}
          </>
        )}

        {error !== null && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <div ref={bottomRef} />
      </div>

      <form onSubmit={submit} className="flex shrink-0 gap-2 border-t p-3">
        <Input
          ref={inputRef}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Ask or log something…"
          maxLength={MAX_CHAT_MESSAGE_LENGTH}
          disabled={isStreaming}
          aria-label="Message"
        />
        <Button type="submit" size="icon" disabled={isStreaming || draft.trim() === ""}>
          <Send className="h-4 w-4" />
          <span className="sr-only">Send</span>
        </Button>
      </form>
    </div>
  );
}

/**
 * What the turn is doing, while it is doing it.
 *
 * The bouncing dots this replaces were honest about *something* happening and
 * silent about what, which is the difference between a wait that feels
 * purposeful and one that feels hung — and a model call answering "log 2 eggs"
 * can take several seconds before a single token exists.
 *
 * The dots stay alongside the words: they carry the "still working" signal
 * without the reader having to re-read the label to check it changed.
 */
function StageIndicator({ stage }: { stage: ChatStage | null }) {
  const label = stage === null ? "Thinking" : CHAT_STAGE_LABELS[stage];

  return (
    <div className="flex items-center gap-2 px-1">
      <div className="flex gap-1" aria-hidden>
        {[0, 150, 300].map((delay) => (
          <span
            key={delay}
            className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/60"
            style={{ animationDelay: `${delay}ms` }}
          />
        ))}
      </div>
      {/* The live region wrapping this announces changes on its own, so the
          label needs no role of its own — and must not claim one, or the same
          text is read twice. */}
      <span className="text-xs text-muted-foreground">{label}…</span>
    </div>
  );
}

function Message({ message }: { message: ChatMessageDto }) {
  return (
    <div className="space-y-1.5">
      {message.toolCalls.length > 0 && (
        <div className="space-y-1.5">
          {message.toolCalls.map((call, index) => (
            <ToolCallCard key={`${call.name}-${index}`} call={call} />
          ))}
        </div>
      )}
      <Bubble role={message.role}>{message.content}</Bubble>
    </div>
  );
}

function Bubble({ role, children }: { role: "USER" | "ASSISTANT"; children: React.ReactNode }) {
  const isUser = role === "USER";
  return (
    <div className={isUser ? "flex justify-end" : "flex justify-start"}>
      <div
        className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm ${
          isUser ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm bg-muted"
        }`}
      >
        {children}
      </div>
    </div>
  );
}
