import { Badge } from "@/components/ui/badge";
import { ScanLine, Sparkles } from "lucide-react";
import type { NutritionExtraction } from "@healthify/shared";

interface Props {
  extraction: NutritionExtraction;
  provider: "mock" | "gemini";
}

/**
 * States plainly where these numbers came from, and how much to trust them.
 *
 * Two variants, because reading a printed label and guessing at a plate are not
 * the same act and should not look the same. A transcription that says
 * "AI-estimated" undersells it; an estimate that says "read from the label"
 * is a lie. The distinction comes from the data (`extractionType`), not from
 * anything the UI decides.
 *
 * The banner is not dismissible. A user who scrolls past a dismissible warning
 * has dismissed it, and the whole point is that these values are unverified
 * until a person looks at them.
 */
export default function ExtractionBanner({ extraction, provider }: Props) {
  const isLabel = extraction.extractionType === "LABEL";
  const percent = Math.round(extraction.confidence * 100);

  return (
    <div
      className={
        isLabel
          ? "rounded-lg border border-sky-500/40 bg-sky-500/5 p-3"
          : "rounded-lg border border-amber-500/50 bg-amber-500/10 p-3"
      }
    >
      <div className="flex items-start gap-2.5">
        {isLabel ? (
          <ScanLine className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
        ) : (
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-500" />
        )}

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold">
              {isLabel ? "Read from a nutrition label" : "AI-estimated nutrition"}
            </p>
            <Badge variant="secondary" className="tabular-nums">
              {percent}% confident
            </Badge>
            {provider === "mock" && (
              <Badge variant="outline" className="text-xs">
                sample data
              </Badge>
            )}
          </div>

          <p className="mt-1 text-sm text-muted-foreground">
            {isLabel
              ? "Values were transcribed from the printed panel. Check them against the packaging before saving."
              : "Values were estimated from the photo and may be wrong. Review and correct them before saving."}
          </p>

          {extraction.notes !== null && extraction.notes !== "" && (
            <p className="mt-1.5 text-sm italic text-muted-foreground">{extraction.notes}</p>
          )}

          {provider === "mock" && (
            <p className="mt-1.5 text-xs text-muted-foreground">
              The offline sample provider is in use — set <code>AI_PROVIDER=gemini</code> with an
              API key to read real photos.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
