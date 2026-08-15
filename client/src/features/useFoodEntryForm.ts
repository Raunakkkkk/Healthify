import { useState } from "react";
import {
  foodEntryCreateSchema,
  type ExtractionResultDto,
  type Micronutrients,
} from "@healthify/shared";
import { useCreateEntry, useUpdateEntry } from "@/features/useEntries";
import { toCanonicalMicronutrients, type FoodItem } from "@/lib/foodDatabase";
import { describeError, fieldErrorsOf } from "@/lib/errors";
import type { FoodEntryDto, MealType } from "@/types";
import toast from "react-hot-toast";

export type FormMode = "search" | "manual" | "photo";

export interface FormState {
  mealType: MealType;
  foodName: string;
  quantity: string;
  unit: string;
  calories: string;
  proteinG: string;
  carbsG: string;
  fatG: string;
  consumedAt: string;
  micronutrients: Micronutrients;
}

/** `datetime-local` needs `YYYY-MM-DDTHH:mm` in the browser's own zone. */
export function toLocalInputValue(iso: string | undefined): string {
  const date = iso === undefined ? new Date() : new Date(iso);
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

function initialState(entry: FoodEntryDto | null | undefined, defaultMeal: MealType): FormState {
  const isEditing = entry !== null && entry !== undefined;

  return {
    mealType: entry?.mealType ?? defaultMeal,
    foodName: entry?.foodName ?? "",
    quantity: String(entry?.quantity ?? 1),
    unit: entry?.unit ?? "serving",
    calories: isEditing ? String(entry.calories) : "",
    proteinG: isEditing ? String(entry.proteinG) : "",
    carbsG: isEditing ? String(entry.carbsG) : "",
    fatG: isEditing ? String(entry.fatG) : "",
    consumedAt: toLocalInputValue(entry?.consumedAt),
    micronutrients: entry?.micronutrients ?? {},
  };
}

/**
 * Everything the meal form does that is not markup: field state, the three ways
 * a draft can be populated, validation, and the create/update split.
 *
 * Extracted so the dialog is a layout concern and this is a behaviour one — and
 * so the rules here can be tested without rendering a dialog, a Radix portal
 * and a food-search list to check that saving an AI draft sends its `imageId`.
 */
export function useFoodEntryForm({
  editEntry,
  defaultMeal,
  onSaved,
}: {
  editEntry: FoodEntryDto | null | undefined;
  defaultMeal: MealType;
  onSaved: () => void;
}) {
  const createEntry = useCreateEntry();
  const updateEntry = useUpdateEntry();
  const isEditing = editEntry !== null && editEntry !== undefined;

  const [mode, setMode] = useState<FormMode>(isEditing ? "manual" : "search");
  const [form, setForm] = useState<FormState>(() => initialState(editEntry, defaultMeal));
  const [errors, setErrors] = useState<Record<string, string>>({});

  /**
   * Kept so the banner stays visible while the user edits. Cleared the moment
   * they go back to search or manual entry, so a hand-typed meal can never
   * carry an "AI-estimated" banner from a previous attempt.
   */
  const [extracted, setExtracted] = useState<ExtractionResultDto | null>(null);

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    // Clearing on edit rather than on submit: leaving a stale message under a
    // field the user is actively fixing reads as though the fix did not take.
    setErrors((previous) => {
      if (previous[key] === undefined) return previous;
      const { [key]: _removed, ...rest } = previous;
      return rest;
    });
  };

  const selectFood = (food: FoodItem) => {
    setExtracted(null);
    setForm((previous) => ({
      ...previous,
      foodName: food.name,
      quantity: String(food.quantity),
      unit: food.unit,
      calories: String(food.calories),
      proteinG: String(food.protein),
      carbsG: String(food.carbs),
      fatG: String(food.fats),
      micronutrients: toCanonicalMicronutrients(food.micronutrients),
    }));
    setMode("manual");
  };

  /**
   * Extraction pre-fills the ordinary form; it does not save anything.
   *
   * Every field lands in the same editable input a manual entry uses, and the
   * user still presses "Log food". `consumedAt` is deliberately left at the
   * form's current value — the model knows what the meal is, not when it was
   * eaten.
   */
  const applyExtraction = (result: ExtractionResultDto) => {
    const { extraction } = result;
    setExtracted(result);
    setForm((previous) => ({
      ...previous,
      foodName: extraction.foodName,
      quantity: String(extraction.quantity),
      unit: extraction.unit,
      calories: String(extraction.calories),
      proteinG: String(extraction.proteinG),
      carbsG: String(extraction.carbsG),
      fatG: String(extraction.fatG),
      micronutrients: extraction.micronutrients,
    }));
    setMode("manual");
  };

  const backToSearch = () => {
    setExtracted(null);
    setErrors({});
    setMode("search");
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setErrors({});

    // Validated with the same schema the API uses, so the rules cannot disagree
    // and the user sees the failure without a round trip.
    const parsed = foodEntryCreateSchema.safeParse({
      mealType: form.mealType,
      foodName: form.foodName,
      quantity: Number(form.quantity),
      unit: form.unit,
      calories: Number(form.calories),
      proteinG: form.proteinG === "" ? 0 : Number(form.proteinG),
      carbsG: form.carbsG === "" ? 0 : Number(form.carbsG),
      fatG: form.fatG === "" ? 0 : Number(form.fatG),
      micronutrients: form.micronutrients,
      consumedAt: new Date(form.consumedAt).toISOString(),
      // Links the entry back to the extraction it came from. The server
      // verifies the image belongs to this user and derives the entry's
      // provenance from it, so this cannot be used to forge an AI badge.
      ...(extracted === null ? {} : { imageId: extracted.image?.id }),
    });

    if (!parsed.success) {
      setErrors(
        Object.fromEntries(
          parsed.error.issues.map((issue) => [issue.path.join("."), issue.message]),
        ),
      );
      return;
    }

    const onSuccess = () => {
      toast.success(isEditing ? "Entry updated" : "Entry logged");
      onSaved();
    };

    const onError = (error: unknown) => {
      // A 422 from the server still lands on the right input, so a rule that
      // exists only server-side is not reported as a generic failure.
      setErrors(fieldErrorsOf(error));
      toast.error(describeError(error));
    };

    if (isEditing) {
      updateEntry.mutate({ id: editEntry.id, body: parsed.data }, { onSuccess, onError });
    } else {
      createEntry.mutate(parsed.data, { onSuccess, onError });
    }
  };

  return {
    mode,
    setMode,
    form,
    setField,
    errors,
    extracted,
    isEditing,
    isPending: createEntry.isPending || updateEntry.isPending,
    selectFood,
    applyExtraction,
    backToSearch,
    submit,
  };
}
