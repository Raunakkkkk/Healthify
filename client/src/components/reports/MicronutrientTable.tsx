import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import type { MicronutrientKey, MicronutrientTotal } from "@/types";

interface Props {
  data: MicronutrientTotal[];
}

/**
 * Adult reference daily intakes, keyed by the canonical catalog keys so the
 * units line up with the stored values. Sodium and sugar are upper limits
 * rather than targets, which is why exceeding them is coloured as a warning
 * instead of an achievement.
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

const UPPER_LIMITS = new Set<MicronutrientKey>(["sodium_mg", "sugar_g", "cholesterol_mg"]);

/**
 * The bar is clamped because a progress bar cannot render past its own width —
 * but the *number* is not. Sodium at 300% of its limit is the single most
 * important thing this table can tell you, and clamping the figure too would
 * have made it indistinguishable from sitting exactly on the limit.
 */
function barColour(percent: number, isLimit: boolean): string {
  if (isLimit) {
    if (percent > 100) return "bg-red-500";
    if (percent >= 85) return "bg-amber-500";
    return "bg-emerald-500";
  }
  if (percent >= 80) return "bg-emerald-500";
  if (percent >= 50) return "bg-amber-500";
  return "bg-red-400";
}

export default function MicronutrientTable({ data }: Props) {
  const logged = data.filter((row) => row.total > 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Micronutrients</CardTitle>
        <p className="text-sm text-muted-foreground">
          Daily average across the selected range, against adult reference intakes.
        </p>
      </CardHeader>
      <CardContent>
        {logged.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No micronutrient data yet. Entries logged with detailed nutrition will appear here.
          </p>
        ) : (
          <div className="space-y-3">
            {logged.map((row) => {
              const reference = REFERENCE_INTAKE[row.key];
              const isLimit = UPPER_LIMITS.has(row.key);
              const percent = reference === undefined ? null : (row.dailyAverage / reference) * 100;
              const overLimit = isLimit && percent !== null && percent > 100;

              return (
                <div key={row.key} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-medium">
                      {row.label}
                      {isLimit && (
                        <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                          limit
                        </span>
                      )}
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      {row.dailyAverage.toFixed(1)}
                      {reference === undefined ? "" : ` / ${reference}`} {row.unit}
                      <span className="ml-1 text-xs">/day</span>
                      {percent !== null && (
                        <span
                          className={overLimit ? "ml-2 font-semibold text-red-500" : "ml-2 text-xs"}
                        >
                          {Math.round(percent)}%
                        </span>
                      )}
                    </span>
                  </div>
                  {percent !== null && (
                    <Progress
                      value={Math.min(percent, 100)}
                      className="h-2"
                      indicatorClassName={barColour(percent, isLimit)}
                      aria-label={`${row.label}: ${Math.round(percent)} percent of the ${
                        isLimit ? "daily limit" : "reference intake"
                      }`}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
