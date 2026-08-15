import { useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Plus, Pencil, Trash2, Sparkles } from "lucide-react";
import { MEAL_TYPE_LABELS } from "@healthify/shared";
import { useDeleteEntry } from "@/features/useEntries";
import FoodEntryForm from "./FoodEntryForm";
import type { FoodEntryDto, MealType } from "@/types";
import { getMealEmoji, formatTime } from "@/lib/utils";
import { describeError } from "@/lib/errors";
import toast from "react-hot-toast";

interface Props {
  mealType: MealType;
  entries: FoodEntryDto[];
}

export default function MealCard({ mealType, entries }: Props) {
  const [showForm, setShowForm] = useState(false);
  const [editingEntry, setEditingEntry] = useState<FoodEntryDto | null>(null);
  const deleteEntry = useDeleteEntry();

  const totals = entries.reduce(
    (acc, entry) => ({
      calories: acc.calories + entry.calories,
      proteinG: acc.proteinG + entry.proteinG,
      carbsG: acc.carbsG + entry.carbsG,
      fatG: acc.fatG + entry.fatG,
    }),
    { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  );

  const handleDelete = (id: string) => {
    deleteEntry.mutate(id, {
      onSuccess: () => toast.success("Entry deleted"),
      onError: (error) => toast.error(describeError(error)),
    });
  };

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <div className="flex items-center gap-2">
            <span className="text-xl">{getMealEmoji(mealType)}</span>
            <CardTitle className="text-base">{MEAL_TYPE_LABELS[mealType]}</CardTitle>
          </div>
          <Button size="sm" variant="outline" onClick={() => setShowForm(true)}>
            <Plus className="mr-1 h-4 w-4" /> Add
          </Button>
        </CardHeader>

        <CardContent>
          {entries.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              No entries yet. Tap Add to log food.
            </p>
          ) : (
            <>
              <p className="mb-3 text-sm font-medium text-muted-foreground">
                Total: {Math.round(totals.calories)} kcal &middot; Protein:{" "}
                {Math.round(totals.proteinG)}g Carbs: {Math.round(totals.carbsG)}g Fat:{" "}
                {Math.round(totals.fatG)}g
              </p>
              <div className="space-y-2">
                {entries.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between rounded-lg border p-3 transition-colors hover:bg-muted/50"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-medium">{entry.foodName}</p>
                        {entry.source !== "MANUAL" && (
                          <span
                            className="inline-flex items-center gap-1 rounded-full bg-violet-500/10 px-1.5 py-0.5 text-[10px] font-medium text-violet-600 dark:bg-violet-500/20 dark:text-violet-400"
                            title={
                              entry.source === "AI_IMAGE"
                                ? "Extracted from a photo"
                                : "Logged through chat"
                            }
                          >
                            <Sparkles className="h-2.5 w-2.5" />
                            AI
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-muted-foreground">
                        {formatTime(entry.consumedAt)} &middot; {entry.quantity} {entry.unit}
                      </p>
                    </div>

                    <div className="ml-2 flex items-center gap-1">
                      <span className="mr-1 text-sm font-medium tabular-nums">
                        {Math.round(entry.calories)}
                      </span>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        aria-label={`Edit ${entry.foodName}`}
                        onClick={() => {
                          setEditingEntry(entry);
                          setShowForm(true);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-destructive hover:text-destructive"
                        aria-label={`Delete ${entry.foodName}`}
                        disabled={deleteEntry.isPending}
                        onClick={() => handleDelete(entry.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {showForm && (
        <FoodEntryForm
          open={showForm}
          onClose={() => {
            setShowForm(false);
            setEditingEntry(null);
          }}
          defaultMeal={mealType}
          editEntry={editingEntry}
        />
      )}
    </>
  );
}
