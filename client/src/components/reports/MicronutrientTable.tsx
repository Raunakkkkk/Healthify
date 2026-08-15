import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { FlaskConical } from "lucide-react";
import ChartEmpty from "@/components/charts/ChartEmpty";
import type { MicronutrientKey, MicronutrientTotal } from "@/types";

interface Props {
  data: MicronutrientTotal[];
}

/**
 * Adult reference daily intakes, keyed by the canonical catalog keys so the
 * units line up with the stored values.
 */
const REFERENCE_INTAKE: Partial<Record<MicronutrientKey, number>> = {
  vitamin_a_mcg: 900,
  vitamin_c_mg: 90,
  vitamin_d_mcg: 20,
  calcium_mg: 1000,
  iron_mg: 18,
  potassium_mg: 4700,
  magnesium_mg: 420,
  zinc_mg: 11,
  fiber_g: 28,
  sodium_mg: 2300,
  sugar_g: 50,
  cholesterol_mg: 300,
};

/**
 * Sodium, sugar and cholesterol are ceilings, not goals.
 *
 * They are split into their own group rather than mixed into one list, because
 * a single list makes the colours lie: green would mean "you reached it" on one
 * row and "you stayed under it" on the next, and 120% would be an achievement
 * above and a warning below. Two groups, each with one consistent direction.
 */
const UPPER_LIMITS = new Set<MicronutrientKey>(["sodium_mg", "sugar_g", "cholesterol_mg"]);

function barColour(percent: number, isLimit: boolean): string {
  if (isLimit) {
    if (percent > 100) return "bg-chart-fat";
    if (percent >= 85) return "bg-chart-carbs";
    return "bg-chart-calories";
  }
  if (percent >= 80) return "bg-chart-calories";
  if (percent >= 50) return "bg-chart-carbs";
  return "bg-chart-fat";
}

interface Row {
  entry: MicronutrientTotal;
  reference: number | undefined;
  percent: number | null;
  isLimit: boolean;
}

function toRow(entry: MicronutrientTotal): Row {
  const reference = REFERENCE_INTAKE[entry.key];
  return {
    entry,
    reference,
    percent: reference === undefined ? null : (entry.dailyAverage / reference) * 100,
    isLimit: UPPER_LIMITS.has(entry.key),
  };
}

export default function MicronutrientTable({ data }: Props) {
  const rows = data.filter((entry) => entry.total > 0).map(toRow);
  const targets = rows.filter((row) => !row.isLimit);
  const limits = rows.filter((row) => row.isLimit);

  return (
    <Card>
      <CardHeader className="pb-3">
        <h3 className="font-display text-base font-semibold leading-tight">Micronutrients</h3>
        <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
          Daily average across the selected range, against adult reference intakes.
        </p>
      </CardHeader>
      <CardContent className="pt-0">
        {rows.length === 0 ? (
          <ChartEmpty
            icon={FlaskConical}
            title="No micronutrient data yet"
            hint="Entries logged from a nutrition label or with detailed values will appear here."
          />
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            {targets.length > 0 && <Group title="Aim to reach" rows={targets} />}
            {limits.length > 0 && <Group title="Stay under" rows={limits} />}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Group({ title, rows }: { title: string; rows: Row[] }) {
  return (
    <section aria-label={title}>
      <h4 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </h4>
      <ul className="space-y-3">
        {rows.map((row) => (
          <NutrientRow key={row.entry.key} row={row} />
        ))}
      </ul>
    </section>
  );
}

function NutrientRow({ row }: { row: Row }) {
  const { entry, reference, percent, isLimit } = row;
  const exceeded = isLimit && percent !== null && percent > 100;

  return (
    <li className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate font-medium">{entry.label}</span>
        <span className="tabular shrink-0 text-xs text-muted-foreground">
          {entry.dailyAverage.toFixed(1)}
          {reference === undefined ? "" : ` / ${reference}`} {entry.unit}
          {percent !== null && (
            <span
              className={
                exceeded ? "ml-2 font-semibold text-chart-fat" : "ml-2 font-medium text-foreground"
              }
            >
              {Math.round(percent)}%
            </span>
          )}
        </span>
      </div>

      {percent !== null && (
        /*
          The bar is clamped because it cannot render past its own width — but
          the figure above is not. Sodium at 300% of its limit is the single
          most important thing this table can say, and clamping the number too
          would make it indistinguishable from sitting exactly on the limit.
        */
        <div
          className="h-1.5 overflow-hidden rounded-full bg-muted"
          role="meter"
          aria-valuenow={Math.round(percent)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${entry.label}: ${Math.round(percent)} percent of the ${
            isLimit ? "daily limit" : "reference intake"
          }`}
        >
          <div
            className={`h-full rounded-full transition-[width] duration-500 ${barColour(percent, isLimit)}`}
            style={{ width: `${Math.min(percent, 100)}%` }}
          />
        </div>
      )}
    </li>
  );
}
