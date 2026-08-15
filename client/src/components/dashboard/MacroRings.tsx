import { SERIES, type SeriesKey } from "@/components/charts/chartTheme";

interface MacroProps {
  label: string;
  value: number;
  target: number;
  series: SeriesKey;
}

function MiniRing({ label, value, target, series }: MacroProps) {
  const hasTarget = target > 0;
  const ratio = hasTarget ? value / target : 0;
  const pct = Math.min(ratio * 100, 100);
  const radius = 32;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (pct / 100) * circumference;
  const colour = ratio > 1 ? SERIES.over.color : SERIES[series].color;

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative h-[4.5rem] w-[4.5rem] sm:h-20 sm:w-20">
        <svg className="h-full w-full -rotate-90" viewBox="0 0 80 80" aria-hidden>
          <circle
            cx="40"
            cy="40"
            r={radius}
            fill="none"
            stroke="hsl(var(--muted))"
            strokeWidth="7"
          />
          <circle
            cx="40"
            cy="40"
            r={radius}
            fill="none"
            stroke={colour}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-[stroke-dashoffset] duration-700 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="tabular text-sm font-bold leading-none text-foreground">
            {Math.round(value)}
          </span>
          <span className="text-[10px] leading-tight text-muted-foreground">g</span>
        </div>
      </div>
      <div className="text-center">
        <p className="text-xs font-medium text-foreground">{label}</p>
        {hasTarget && (
          <p className="tabular text-[10px] text-muted-foreground">
            {Math.round(ratio * 100)}% of {Math.round(target)}g
          </p>
        )}
      </div>
    </div>
  );
}

interface Props {
  protein: number;
  carbs: number;
  fats: number;
  proteinTarget: number;
  carbsTarget: number;
  fatTarget: number;
}

/**
 * The three macros as rings, coloured by the shared data-visualisation tokens
 * so protein is the same blue here as on every chart. They previously carried
 * their own hex values, which meant the dashboard and the reports page could
 * disagree about which colour meant what.
 *
 * The whole group is described once for assistive technology; three rings each
 * announcing an SVG would be noise, and the figures are already in the text
 * under each ring.
 */
export default function MacroRings({
  protein,
  carbs,
  fats,
  proteinTarget,
  carbsTarget,
  fatTarget,
}: Props) {
  return (
    <div className="flex items-center justify-center gap-5 sm:gap-7">
      <MiniRing label="Protein" value={protein} target={proteinTarget} series="protein" />
      <MiniRing label="Carbs" value={carbs} target={carbsTarget} series="carbs" />
      <MiniRing label="Fat" value={fats} target={fatTarget} series="fat" />
    </div>
  );
}
