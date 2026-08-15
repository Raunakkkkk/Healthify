import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Search, Flame, ChevronLeft, Camera } from "lucide-react";
import {
  MEAL_TYPES,
  MEAL_TYPE_LABELS,
  foodEntryCreateSchema,
  type ExtractionResultDto,
  type Micronutrients,
} from "@healthify/shared";
import ImageUpload from "./ImageUpload";
import ExtractionBanner from "./ExtractionBanner";
import { useCreateEntry, useUpdateEntry } from "@/features/useEntries";
import {
  getCategoryLabel,
  searchFoods,
  toCanonicalMicronutrients,
  type FoodItem,
} from "@/lib/foodDatabase";
import { describeError, fieldErrorsOf } from "@/lib/errors";
import type { FoodEntryDto, MealType } from "@/types";
import toast from "react-hot-toast";

interface Props {
  open: boolean;
  onClose: () => void;
  defaultMeal?: MealType;
  editEntry?: FoodEntryDto | null;
}

interface FormState {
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
function toLocalInputValue(iso: string | undefined): string {
  const date = iso === undefined ? new Date() : new Date(iso);
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

function initialState(
  editEntry: FoodEntryDto | null | undefined,
  defaultMeal: MealType,
): FormState {
  return {
    mealType: editEntry?.mealType ?? defaultMeal,
    foodName: editEntry?.foodName ?? "",
    quantity: String(editEntry?.quantity ?? 1),
    unit: editEntry?.unit ?? "serving",
    calories: editEntry === null || editEntry === undefined ? "" : String(editEntry.calories),
    proteinG: editEntry === null || editEntry === undefined ? "" : String(editEntry.proteinG),
    carbsG: editEntry === null || editEntry === undefined ? "" : String(editEntry.carbsG),
    fatG: editEntry === null || editEntry === undefined ? "" : String(editEntry.fatG),
    consumedAt: toLocalInputValue(editEntry?.consumedAt),
    micronutrients: editEntry?.micronutrients ?? {},
  };
}

export default function FoodEntryForm({
  open,
  onClose,
  defaultMeal = "BREAKFAST",
  editEntry,
}: Props) {
  const createEntry = useCreateEntry();
  const updateEntry = useUpdateEntry();
  const isEditing = editEntry !== null && editEntry !== undefined;

  const [mode, setMode] = useState<"search" | "manual" | "photo">(isEditing ? "manual" : "search");
  const [query, setQuery] = useState("");
  const [form, setForm] = useState<FormState>(() => initialState(editEntry, defaultMeal));
  const [errors, setErrors] = useState<Record<string, string>>({});
  /**
   * Kept so the banner stays visible while the user edits. Cleared the moment
   * they go back to search or manual entry, so a hand-typed meal can never
   * carry an "AI-estimated" banner from a previous attempt.
   */
  const [extracted, setExtracted] = useState<ExtractionResultDto | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // Derived during render rather than synced into state by an effect — the
  // results are a pure function of the query.
  const results = useMemo(() => searchFoods(query), [query]);

  useEffect(() => {
    if (open && mode === "search") {
      const timer = setTimeout(() => searchRef.current?.focus(), 100);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [open, mode]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const selectFood = (food: FoodItem) => {
    setExtracted(null);
    setForm((prev) => ({
      ...prev,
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
    setForm((prev) => ({
      ...prev,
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
    setMode("search");
  };

  const handleSubmit = (event: React.FormEvent) => {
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
      onClose();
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

  const isPending = createEntry.isPending || updateEntry.isPending;

  const fieldError = (name: string) =>
    errors[name] === undefined ? null : (
      <p className="mt-1 text-xs text-destructive" role="alert">
        {errors[name]}
      </p>
    );

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEditing ? "Edit entry" : "Log food"}</DialogTitle>
          <DialogDescription>
            {mode === "search"
              ? "Search common foods, scan a photo, or enter it manually."
              : mode === "photo"
                ? "Upload a nutrition label or a photo of your meal."
                : "Check the values and save."}
          </DialogDescription>
        </DialogHeader>

        {mode === "photo" && !isEditing ? (
          <ImageUpload onExtracted={applyExtraction} onCancel={backToSearch} />
        ) : mode === "search" && !isEditing ? (
          <div className="space-y-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={searchRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search foods…"
                className="pl-9"
                aria-label="Search foods"
              />
            </div>

            <ScrollArea className="h-72 rounded-md border">
              {results.length === 0 ? (
                <p className="p-6 text-center text-sm text-muted-foreground">
                  Nothing matched “{query}”. Enter it manually instead.
                </p>
              ) : (
                <div className="divide-y">
                  {results.map((food) => (
                    <button
                      key={food.name}
                      type="button"
                      onClick={() => selectFood(food)}
                      className="flex w-full items-center justify-between p-3 text-left transition-colors hover:bg-muted/50"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{food.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {food.quantity} {food.unit} &middot; {getCategoryLabel(food.category)}
                        </p>
                      </div>
                      <Badge variant="secondary" className="ml-2 shrink-0 gap-1">
                        <Flame className="h-3 w-3" />
                        {food.calories}
                      </Badge>
                    </button>
                  ))}
                </div>
              )}
            </ScrollArea>

            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="outline" onClick={() => setMode("photo")}>
                <Camera className="mr-2 h-4 w-4" />
                Scan a photo
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setExtracted(null);
                  setMode("manual");
                }}
              >
                Enter manually
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {!isEditing && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="-ml-2"
                onClick={backToSearch}
              >
                <ChevronLeft className="mr-1 h-4 w-4" /> Back to search
              </Button>
            )}

            {/*
              Above the fields, not below them: the user must know these numbers
              are unverified before they read them, not after.
            */}
            {extracted !== null && (
              <ExtractionBanner extraction={extracted.extraction} provider={extracted.provider} />
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="foodName">Food</Label>
                <Input
                  id="foodName"
                  value={form.foodName}
                  onChange={(event) => set("foodName", event.target.value)}
                  required
                />
                {fieldError("foodName")}
              </div>
              <div>
                <Label htmlFor="mealType">Meal</Label>
                <Select
                  value={form.mealType}
                  onValueChange={(value) => set("mealType", value as MealType)}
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
              <div>
                <Label htmlFor="quantity">Quantity</Label>
                <Input
                  id="quantity"
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={form.quantity}
                  onChange={(event) => set("quantity", event.target.value)}
                />
                {fieldError("quantity")}
              </div>
              <div>
                <Label htmlFor="unit">Unit</Label>
                <Input
                  id="unit"
                  value={form.unit}
                  onChange={(event) => set("unit", event.target.value)}
                />
                {fieldError("unit")}
              </div>
              <div>
                <Label htmlFor="calories">Calories</Label>
                <Input
                  id="calories"
                  type="number"
                  min="0"
                  value={form.calories}
                  onChange={(event) => set("calories", event.target.value)}
                  required
                />
                {fieldError("calories")}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label htmlFor="proteinG">Protein (g)</Label>
                <Input
                  id="proteinG"
                  type="number"
                  step="0.1"
                  min="0"
                  value={form.proteinG}
                  onChange={(event) => set("proteinG", event.target.value)}
                />
                {fieldError("proteinG")}
              </div>
              <div>
                <Label htmlFor="carbsG">Carbs (g)</Label>
                <Input
                  id="carbsG"
                  type="number"
                  step="0.1"
                  min="0"
                  value={form.carbsG}
                  onChange={(event) => set("carbsG", event.target.value)}
                />
                {fieldError("carbsG")}
              </div>
              <div>
                <Label htmlFor="fatG">Fat (g)</Label>
                <Input
                  id="fatG"
                  type="number"
                  step="0.1"
                  min="0"
                  value={form.fatG}
                  onChange={(event) => set("fatG", event.target.value)}
                />
                {fieldError("fatG")}
              </div>
            </div>

            <div>
              <Label htmlFor="consumedAt">When</Label>
              <Input
                id="consumedAt"
                type="datetime-local"
                value={form.consumedAt}
                onChange={(event) => set("consumedAt", event.target.value)}
                required
              />
              {fieldError("consumedAt")}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Saving…" : isEditing ? "Save changes" : "Log food"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
