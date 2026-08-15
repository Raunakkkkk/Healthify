/**
 * The one tooltip.
 *
 * Recharts' default is styled with an inline `contentStyle` object, which the
 * four charts each carried a near-identical copy of. This renders real markup
 * instead, so it inherits the app's card, border and radius tokens and needs no
 * separate dark-mode handling.
 *
 * The swatch matters more than it looks: on a chart with three stacked series
 * the colour is the only thing tying a row of this tooltip to a band on the
 * screen, and recharts' default renders the name in colour instead — coloured
 * *text* at 11px is exactly the case where a contrast ratio fails.
 */

export interface TooltipRow {
  key: string;
  label: string;
  color: string;
  value: string;
}

interface Props {
  title: string;
  rows: TooltipRow[];
  footer?: string | undefined;
}

export function TooltipCard({ title, rows, footer }: Props) {
  return (
    <div className="min-w-40 rounded-lg border border-border bg-card p-2.5 text-card-foreground shadow-lg">
      <p className="mb-1.5 text-xs font-semibold">{title}</p>
      <div className="space-y-1">
        {rows.map((row) => (
          <div key={row.key} className="flex items-center justify-between gap-4 text-xs">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span
                aria-hidden
                className="h-2 w-2 shrink-0 rounded-[2px]"
                style={{ background: row.color }}
              />
              {row.label}
            </span>
            <span className="tabular font-medium">{row.value}</span>
          </div>
        ))}
      </div>
      {footer !== undefined && (
        <p className="mt-1.5 border-t border-border pt-1.5 text-[11px] text-muted-foreground">
          {footer}
        </p>
      )}
    </div>
  );
}
