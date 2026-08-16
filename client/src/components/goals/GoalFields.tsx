import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Beef, Droplets, Flame, Weight, Wheat } from "lucide-react";

export interface GoalFormState {
  dailyCalories: string;
  proteinG: string;
  carbsG: string;
  fatG: string;
  targetWeightKg: string;
  startDate: string;
  endDate: string;
}

interface FieldProps {
  id: keyof GoalFormState;
  label: string;
  unit: string;
  icon: typeof Flame;
  value: string;
  error: string | undefined;
  onChange: (value: string) => void;
}

/*
  `space-y-1.5` on the wrapper rather than a margin on either element: the label,
  the input and the error message are one stack, and spacing them from the
  outside keeps the gap identical whether or not the error is showing.
*/
function NumberField({ id, label, unit, icon: Icon, value, error, onChange }: FieldProps) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="flex items-center gap-1.5">
        <Icon className="h-3.5 w-3.5 text-muted-foreground" />
        {label}
        <span className="text-xs font-normal text-muted-foreground">({unit})</span>
      </Label>
      <Input
        id={id}
        type="number"
        min="0"
        step="1"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error !== undefined}
      />
      {error !== undefined && (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

interface Props {
  form: GoalFormState;
  errors: Record<string, string>;
  onChange: (key: keyof GoalFormState, value: string) => void;
}

/**
 * The target inputs, extracted from the form shell so each piece stays small
 * enough to read. Purely presentational — it owns no state and performs no
 * requests.
 */
export default function GoalFields({ form, errors, onChange }: Props) {
  const macroCalories =
    Number(form.proteinG || 0) * 4 + Number(form.carbsG || 0) * 4 + Number(form.fatG || 0) * 9;
  const calorieTarget = Number(form.dailyCalories || 0);
  const drift = calorieTarget > 0 ? Math.abs(macroCalories - calorieTarget) : 0;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField
          id="dailyCalories"
          label="Daily calories"
          unit="kcal"
          icon={Flame}
          value={form.dailyCalories}
          error={errors.dailyCalories}
          onChange={(value) => onChange("dailyCalories", value)}
        />
        <NumberField
          id="targetWeightKg"
          label="Target weight"
          unit="kg, optional"
          icon={Weight}
          value={form.targetWeightKg}
          error={errors.targetWeightKg}
          onChange={(value) => onChange("targetWeightKg", value)}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <NumberField
          id="proteinG"
          label="Protein"
          unit="g"
          icon={Beef}
          value={form.proteinG}
          error={errors.proteinG}
          onChange={(value) => onChange("proteinG", value)}
        />
        <NumberField
          id="carbsG"
          label="Carbs"
          unit="g"
          icon={Wheat}
          value={form.carbsG}
          error={errors.carbsG}
          onChange={(value) => onChange("carbsG", value)}
        />
        <NumberField
          id="fatG"
          label="Fat"
          unit="g"
          icon={Droplets}
          value={form.fatG}
          error={errors.fatG}
          onChange={(value) => onChange("fatG", value)}
        />
      </div>

      {/*
        A non-blocking hint, not a validation rule. Macros that do not sum to the
        calorie target are a common typo, but they are also a legitimate choice
        (people often set macro floors rather than an exact split), so this
        informs without preventing a save.
      */}
      {calorieTarget > 0 && macroCalories > 0 && drift > calorieTarget * 0.1 && (
        <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
          Your macros add up to {Math.round(macroCalories)} kcal, which is {Math.round(drift)} kcal
          away from your {calorieTarget} kcal target. That is fine if it is deliberate.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="startDate">Starts</Label>
          <Input
            id="startDate"
            type="date"
            value={form.startDate}
            onChange={(event) => onChange("startDate", event.target.value)}
            aria-invalid={errors.startDate !== undefined}
          />
          {errors.startDate !== undefined && (
            <p className="text-xs text-destructive" role="alert">
              {errors.startDate}
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="endDate">
            Ends <span className="text-xs font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Input
            id="endDate"
            type="date"
            value={form.endDate}
            onChange={(event) => onChange("endDate", event.target.value)}
            aria-invalid={errors.endDate !== undefined}
          />
          {errors.endDate !== undefined && (
            <p className="text-xs text-destructive" role="alert">
              {errors.endDate}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
