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

export default function MicronutrientTable({ data }: Props) {
  const logged = data.filter((row) => row.total > 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Micronutrients</CardTitle>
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
              const percent =
                reference === undefined ? 0 : Math.min((row.dailyAverage / reference) * 100, 100);

              return (
                <div key={row.key} className="space-y-1">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">{row.label}</span>
                    <span className="text-muted-foreground tabular-nums">
                      {row.dailyAverage.toFixed(1)}
                      {reference === undefined ? "" : ` / ${reference}`} {row.unit}
                      <span className="ml-1 text-xs">/day</span>
                    </span>
                  </div>
                  {reference !== undefined && (
                    <Progress
                      value={percent}
                      className="h-2"
                      indicatorClassName={
                        isLimit
                          ? percent >= 100
                            ? "bg-red-400"
                            : "bg-emerald-500"
                          : percent >= 80
                            ? "bg-emerald-500"
                            : percent >= 50
                              ? "bg-amber-500"
                              : "bg-red-400"
                      }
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
