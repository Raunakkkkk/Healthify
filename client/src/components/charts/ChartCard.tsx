import type { ReactNode } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

/**
 * The frame every chart sits in: heading, optional controls, legend, the plot,
 * and — the part that matters — the same numbers as a real table for anyone who
 * cannot see the plot.
 *
 * A chart is a picture of data. `aria-label="Calorie trend chart"` announces
 * that a picture exists and tells a screen-reader user nothing they wanted to
 * know; it is the accessibility equivalent of alt text reading "image". The
 * honest fix is to render the underlying figures as a `<table>` and hide it
 * visually — assistive technology then gets the actual data, navigable by row
 * and column, and sighted users get the chart. Neither is a degraded version of
 * the other.
 *
 * The SVG is `aria-hidden` for the same reason: recharts emits dozens of
 * unlabelled `<path>` elements, and letting a reader walk them produces noise
 * that actively obstructs reaching the table below.
 */

export interface ChartTable {
  caption: string;
  columns: string[];
  rows: Array<{ key: string; header: string; cells: string[] }>;
}

interface Props {
  title: string;
  description?: string;
  /** Range selectors, unit toggles — anything that changes what is plotted. */
  controls?: ReactNode;
  legend?: ReactNode;
  /** Rendered when there is nothing to plot, in place of the chart and table. */
  empty?: ReactNode;
  table: ChartTable | null;
  children: ReactNode;
  className?: string;
}

export default function ChartCard({
  title,
  description,
  controls,
  legend,
  empty,
  table,
  children,
  className,
}: Props) {
  const isEmpty = empty !== undefined && empty !== null;

  return (
    <Card className={className}>
      <CardHeader className="gap-3 pb-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <h3 className="font-display text-base font-semibold leading-tight">{title}</h3>
          {description !== undefined && (
            <p className="mt-1 text-xs text-muted-foreground sm:text-sm">{description}</p>
          )}
        </div>
        {controls !== undefined && <div className="shrink-0">{controls}</div>}
      </CardHeader>

      <CardContent className="pt-0">
        {isEmpty ? (
          empty
        ) : (
          <figure className="m-0">
            {legend !== undefined && <figcaption className="sr-only">{title}</figcaption>}
            {legend}
            <div aria-hidden className="mt-1">
              {children}
            </div>
            {table !== null && <AccessibleTable table={table} />}
          </figure>
        )}
      </CardContent>
    </Card>
  );
}

function AccessibleTable({ table }: { table: ChartTable }) {
  return (
    <table className="sr-only">
      <caption>{table.caption}</caption>
      <thead>
        <tr>
          <th scope="col">{table.columns[0]}</th>
          {table.columns.slice(1).map((column) => (
            <th key={column} scope="col">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.rows.map((row) => (
          <tr key={row.key}>
            <th scope="row">{row.header}</th>
            {row.cells.map((cell, index) => (
              // Cells are positional and may legitimately repeat ("0 kcal"
              // twice), so the column name is what makes the key unique.
              <td key={table.columns[index + 1] ?? String(index)}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
