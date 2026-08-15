/**
 * A legend rendered as markup rather than inside the SVG.
 *
 * Recharts' `<Legend />` draws into the chart, which costs vertical space the
 * plot needs on a phone, wraps badly, and re-derives its own colours. This sits
 * above the plot in normal flow, wraps like text, and is handed the same
 * tokens the series use.
 *
 * It is inside the `aria-hidden` figure's visible half deliberately — the
 * accessible table names its own columns, so announcing the legend too would
 * read the series names twice.
 */

export interface LegendItem {
  label: string;
  color: string;
  /** Dashed swatch for reference lines, which are drawn dashed. */
  dashed?: boolean;
}

export default function ChartLegend({ items }: { items: LegendItem[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pb-1" aria-hidden>
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {item.dashed === true ? (
            <span
              className="h-0 w-3.5 shrink-0 border-t-2 border-dashed"
              style={{ borderColor: item.color }}
            />
          ) : (
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
              style={{ background: item.color }}
            />
          )}
          {item.label}
        </li>
      ))}
    </ul>
  );
}
