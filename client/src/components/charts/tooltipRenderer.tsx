import type { TooltipContentProps } from "recharts";
import { TooltipCard, type TooltipRow } from "./ChartTooltip";

export interface TooltipConfig<TPoint> {
  /** Heading — usually the full date, which the axis abbreviates. */
  title: (point: TPoint) => string;
  /** One row per series. Return null to omit a series from this tooltip. */
  row: (entry: { dataKey: string; value: number }, point: TPoint) => Omit<TooltipRow, "key"> | null;
  footer?: (point: TPoint) => string | undefined;
}

/**
 * Builds the `content` render function recharts expects.
 *
 * A factory rather than a component because every chart formats its values
 * differently (kcal, grams, percent) while sharing the frame — and because
 * recharts calls `content` with its own props, so the per-chart configuration
 * has to be captured in a closure rather than passed as props.
 */
export function tooltipRenderer<TPoint>(config: TooltipConfig<TPoint>) {
  // Recharts' own default generics, not narrowed ones. Under
  // `exactOptionalPropertyTypes` a `TooltipContentProps<number, string>` is not
  // assignable to the `ContentType` the `content` prop expects — the value type
  // appears contravariantly in the nested `formatter` — so the narrowing is
  // done on the values below instead of in the signature.
  return function render({ active, payload }: TooltipContentProps) {
    if (active !== true || payload.length === 0) return null;

    // Every entry carries the whole datum, so the first one is enough to
    // recover the point — the series' own value is read per entry below.
    const point = payload[0]?.payload as TPoint | undefined;
    if (point === undefined) return null;

    const rows: TooltipRow[] = [];
    for (const entry of payload) {
      const value = typeof entry.value === "number" ? entry.value : null;
      const dataKey = typeof entry.dataKey === "string" ? entry.dataKey : null;
      if (value === null || dataKey === null) continue;

      const row = config.row({ dataKey, value }, point);
      if (row !== null) rows.push({ key: dataKey, ...row });
    }

    if (rows.length === 0) return null;

    return (
      <TooltipCard
        title={config.title(point)}
        rows={rows}
        footer={config.footer?.(point) ?? undefined}
      />
    );
  };
}
