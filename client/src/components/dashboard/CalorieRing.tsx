import { useId } from "react";

interface Props {
  consumed: number;
  target: number;
}

/**
 * Today's intake as a ring.
 *
 * The arc is clamped at a full circle while the *number* is not — a second lap
 * would land at an angle indistinguishable from a fraction of the first, so
 * 2600 of 2400 would draw as though it were 200. The overshoot is carried by
 * colour and by the figure underneath instead, which is unambiguous.
 */
export default function CalorieRing({ consumed, target }: Props) {
  const gradientId = useId();

  const hasTarget = target > 0;
  const pct = hasTarget ? Math.min((consumed / target) * 100, 100) : 0;
  const isOver = hasTarget && consumed > target;
  const radius = 80;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (pct / 100) * circumference;

  return (
    <div className="flex flex-col items-center">
      <div className="relative h-40 w-40 sm:h-48 sm:w-48">
        <svg className="h-full w-full -rotate-90" viewBox="0 0 200 200" aria-hidden>
          <defs>
            <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="hsl(var(--chart-calories))" />
              <stop offset="100%" stopColor="hsl(var(--primary))" />
            </linearGradient>
          </defs>
          <circle
            cx="100"
            cy="100"
            r={radius}
            fill="none"
            stroke="hsl(var(--muted))"
            strokeWidth="14"
          />
          <circle
            cx="100"
            cy="100"
            r={radius}
            fill="none"
            stroke={isOver ? "hsl(var(--chart-over))" : `url(#${gradientId})`}
            strokeWidth="14"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-[stroke-dashoffset] duration-1000 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span
            className={`tabular font-display text-4xl font-bold leading-none sm:text-5xl ${
              isOver ? "text-chart-over" : "text-foreground"
            }`}
          >
            {Math.round(consumed).toLocaleString()}
          </span>
          <span className="tabular mt-1 text-xs text-muted-foreground sm:text-sm">
            {hasTarget ? `of ${target.toLocaleString()} kcal` : "kcal today"}
          </span>
        </div>
      </div>

      <p className="tabular mt-3 text-sm font-medium">
        {!hasTarget ? (
          <span className="text-muted-foreground">Set a goal to track progress</span>
        ) : isOver ? (
          <span className="text-chart-over">
            {Math.round(consumed - target).toLocaleString()} kcal over
          </span>
        ) : (
          <span className="text-primary">
            {Math.round(target - consumed).toLocaleString()} kcal left
          </span>
        )}
      </p>
    </div>
  );
}
