import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MEAL_TYPES, MEAL_TYPE_LABELS } from "@healthify/shared";
import type { FormState } from "@/features/useFoodEntryForm";
import type { MealType } from "@/types";

interface Props {
  form: FormState;
  errors: Record<string, string>;
  setField: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

/**
 * One numeric field, wired for accessibility.
 *
 * `aria-invalid` and `aria-describedby` are the pieces that make a validation
 * message reach a screen reader: without them the red text under the input is
 * unassociated content that a reader has no reason to announce when focus
 * lands on the field it describes.
 */
function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error: string | undefined;
  children: (props: {
    id: string;
    "aria-invalid": boolean;
    "aria-describedby"?: string;
  }) => React.ReactNode;
}) {
  const errorId = `${id}-error`;

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children({
        id,
        "aria-invalid": error !== undefined,
        ...(error === undefined ? {} : { "aria-describedby": errorId }),
      })}
      {error !== undefined && (
        <p id={errorId} className="text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export default function FoodEntryFields({ form, errors, setField }: Props) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="foodName" label="Food" error={errors.foodName}>
          {(props) => (
            <Input
              {...props}
              value={form.foodName}
              onChange={(event) => setField("foodName", event.target.value)}
              required
            />
          )}
        </Field>

        <div className="space-y-1.5">
          <Label htmlFor="mealType">Meal</Label>
          <Select
            value={form.mealType}
            onValueChange={(value) => setField("mealType", value as MealType)}
          >
            <SelectTrigger id="mealType">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MEAL_TYPES.map((meal) => (
                <SelectItem key={meal} value={meal}>
                  {MEAL_TYPE_LABELS[meal]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Field id="quantity" label="Quantity" error={errors.quantity}>
          {(props) => (
            <Input
              {...props}
              type="number"
              step="0.1"
              min="0.1"
              // `decimal` rather than `numeric`: portions are fractional, and
              // `numeric` gives a phone keypad with no decimal point.
              inputMode="decimal"
              value={form.quantity}
              onChange={(event) => setField("quantity", event.target.value)}
            />
          )}
        </Field>

        <Field id="unit" label="Unit" error={errors.unit}>
          {(props) => (
            <Input
              {...props}
              value={form.unit}
              onChange={(event) => setField("unit", event.target.value)}
            />
          )}
        </Field>

        <Field id="calories" label="Calories" error={errors.calories}>
          {(props) => (
            <Input
              {...props}
              type="number"
              min="0"
              inputMode="numeric"
              value={form.calories}
              onChange={(event) => setField("calories", event.target.value)}
              required
            />
          )}
        </Field>
      </div>

      <fieldset className="grid grid-cols-3 gap-3">
        <legend className="sr-only">Macronutrients in grams</legend>
        {(
          [
            { key: "proteinG", label: "Protein (g)" },
            { key: "carbsG", label: "Carbs (g)" },
            { key: "fatG", label: "Fat (g)" },
          ] as const
        ).map((macro) => (
          <Field key={macro.key} id={macro.key} label={macro.label} error={errors[macro.key]}>
            {(props) => (
              <Input
                {...props}
                type="number"
                step="0.1"
                min="0"
                inputMode="decimal"
                value={form[macro.key]}
                onChange={(event) => setField(macro.key, event.target.value)}
              />
            )}
          </Field>
        ))}
      </fieldset>

      <Field id="consumedAt" label="When" error={errors.consumedAt}>
        {(props) => (
          <Input
            {...props}
            type="datetime-local"
            value={form.consumedAt}
            onChange={(event) => setField("consumedAt", event.target.value)}
            required
          />
        )}
      </Field>
    </div>
  );
}
