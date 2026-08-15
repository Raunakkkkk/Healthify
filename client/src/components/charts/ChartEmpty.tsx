import type { LucideIcon } from "lucide-react";

/**
 * What a chart shows when it has nothing to show.
 *
 * Deliberately not a chart of zeros. A flat line along the axis is a claim —
 * "you ate nothing for seven days" — and an empty range and a range of genuine
 * zeros are different facts that must not render identically.
 */
export default function ChartEmpty({
  icon: Icon,
  title,
  hint,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
}) {
  return (
    <div className="flex h-56 flex-col items-center justify-center rounded-lg border border-dashed px-6 text-center sm:h-72">
      <Icon className="mb-3 h-8 w-8 text-muted-foreground/50" aria-hidden />
      <p className="text-sm font-medium">{title}</p>
      <p className="mt-1 max-w-xs text-sm text-muted-foreground">{hint}</p>
    </div>
  );
}
