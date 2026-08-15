import { Check, Loader2, X } from "lucide-react";
import type { ChatToolCall } from "@healthify/shared";

/**
 * What the assistant did, shown as it happens.
 *
 * An assistant that writes to a user's data should not do so invisibly. These
 * cards make each action legible at the moment it runs — "Logged Boiled egg ×2
 * — 156 kcal" — rather than leaving the user to infer it from prose that may or
 * may not be accurate about what actually occurred. The summary comes from the
 * tool's real result, not from the model's description of it.
 */
export default function ToolCallCard({ call }: { call: ChatToolCall }) {
  const isRunning = call.summary === "…";

  return (
    <div
      className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs ${
        call.ok ? "border-border bg-muted/40" : "border-destructive/40 bg-destructive/5"
      }`}
    >
      {isRunning ? (
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" />
      ) : call.ok ? (
        <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-500" />
      ) : (
        <X className="h-3.5 w-3.5 shrink-0 text-destructive" />
      )}

      <span className={call.ok ? "text-muted-foreground" : "text-destructive"}>
        {isRunning ? describeRunning(call.name) : call.summary}
      </span>
    </div>
  );
}

/** Present tense while it runs, so the card reads as an action rather than a label. */
function describeRunning(name: string): string {
  switch (name) {
    case "create_food_entry":
      return "Logging your meal…";
    case "list_food_entries":
      return "Looking up your entries…";
    case "delete_food_entry":
      return "Deleting the entry…";
    case "get_active_goal":
      return "Checking your goal…";
    case "update_goal":
      return "Updating your goal…";
    case "get_weekly_summary":
      return "Summarising your week…";
    default:
      return `Running ${name}…`;
  }
}
