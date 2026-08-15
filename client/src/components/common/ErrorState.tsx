import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api-client";
import { describeError } from "@/lib/errors";

interface Props {
  error: unknown;
  onRetry?: () => void;
  compact?: boolean;
}

/**
 * The one failure state.
 *
 * Three screens each carried their own copy of this markup, which is how they
 * came to disagree about whether a failed request offered a retry — the reports
 * page did not, so a transient network blip left it permanently blank until the
 * user thought to reload.
 *
 * `role="alert"` so the failure is announced rather than silently replacing the
 * content a screen-reader user was reading.
 */
export default function ErrorState({ error, onRetry, compact = false }: Props) {
  const isOffline = error instanceof ApiError && error.code === "NETWORK_ERROR";

  return (
    <div
      role="alert"
      className={`rounded-lg border border-destructive/40 bg-destructive/5 text-center ${
        compact ? "p-4" : "p-6 sm:p-8"
      }`}
    >
      {!compact && <AlertTriangle className="mx-auto mb-3 h-6 w-6 text-destructive" aria-hidden />}
      <p className="text-sm font-medium text-destructive">{describeError(error)}</p>
      {isOffline && (
        <p className="mt-1 text-xs text-muted-foreground">
          Your entries are safe — nothing was lost.
        </p>
      )}
      {onRetry !== undefined && (
        <Button variant="outline" size="sm" className="mt-3 gap-1.5" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden />
          Try again
        </Button>
      )}
    </div>
  );
}
