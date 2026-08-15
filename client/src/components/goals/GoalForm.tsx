import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { History, Pencil, Save, Target, Trash2, X } from "lucide-react";
import { format } from "date-fns";
import { goalCreateSchema } from "@healthify/shared";
import { useCreateGoal, useDeleteGoal, useGoals, useUpdateGoal } from "@/features/useGoals";
import { describeError, fieldErrorsOf } from "@/lib/errors";
import GoalFields, { type GoalFormState } from "./GoalFields";
import type { GoalDto } from "@/types";
import toast from "react-hot-toast";

function emptyForm(): GoalFormState {
  return {
    dailyCalories: "",
    proteinG: "",
    carbsG: "",
    fatG: "",
    targetWeightKg: "",
    startDate: format(new Date(), "yyyy-MM-dd"),
    endDate: "",
  };
}

function formFromGoal(goal: GoalDto): GoalFormState {
  return {
    dailyCalories: String(goal.dailyCalories),
    proteinG: String(goal.proteinG),
    carbsG: String(goal.carbsG),
    fatG: String(goal.fatG),
    targetWeightKg: goal.targetWeightKg === null ? "" : String(goal.targetWeightKg),
    startDate: goal.startDate,
    endDate: goal.endDate ?? "",
  };
}

/**
 * Goal creation, editing and history.
 *
 * Was 888 lines of hand-managed state with per-field enable toggles. The
 * targets are now plain inputs validated by the shared schema, the goal list
 * comes from TanStack Query, and the inputs themselves live in `GoalFields`.
 */
export default function GoalForm() {
  const goals = useGoals();
  const createGoal = useCreateGoal();
  const updateGoal = useUpdateGoal();
  const deleteGoal = useDeleteGoal();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<GoalFormState>(emptyForm);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const set = (key: keyof GoalFormState, value: string) => {
    setForm((previous) => ({ ...previous, [key]: value }));
  };

  const reset = () => {
    setEditingId(null);
    setForm(emptyForm());
    setErrors({});
  };

  const startEditing = (goal: GoalDto) => {
    setEditingId(goal.id);
    setForm(formFromGoal(goal));
    setErrors({});
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setErrors({});

    const parsed = goalCreateSchema.safeParse({
      dailyCalories: Number(form.dailyCalories),
      proteinG: form.proteinG === "" ? 0 : Number(form.proteinG),
      carbsG: form.carbsG === "" ? 0 : Number(form.carbsG),
      fatG: form.fatG === "" ? 0 : Number(form.fatG),
      targetWeightKg: form.targetWeightKg === "" ? null : Number(form.targetWeightKg),
      startDate: form.startDate,
      endDate: form.endDate === "" ? null : form.endDate,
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
      toast.success(editingId === null ? "Goal created" : "Goal updated");
      reset();
    };

    const onError = (error: unknown) => {
      setErrors(fieldErrorsOf(error));
      // GOAL_OVERLAP has no single offending field, so it surfaces as a toast
      // with the API's own wording.
      toast.error(describeError(error));
    };

    if (editingId === null) {
      createGoal.mutate(parsed.data, { onSuccess, onError });
    } else {
      updateGoal.mutate({ id: editingId, body: parsed.data }, { onSuccess, onError });
    }
  };

  const handleDelete = (id: string) => {
    deleteGoal.mutate(id, {
      onSuccess: () => {
        toast.success("Goal deleted");
        if (editingId === id) reset();
      },
      onError: (error) => toast.error(describeError(error)),
    });
  };

  const isSaving = createGoal.isPending || updateGoal.isPending;
  const items = goals.data?.items ?? [];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Target className="h-4 w-4" />
            {editingId === null ? "New goal" : "Edit goal"}
          </CardTitle>
          <CardDescription>
            Goals apply to a date range. Only one can be active on any given day, so ranges cannot
            overlap.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <GoalFields form={form} errors={errors} onChange={set} />

            <div className="flex gap-2">
              <Button type="submit" disabled={isSaving} className="gap-2">
                <Save className="h-4 w-4" />
                {isSaving ? "Saving…" : editingId === null ? "Create goal" : "Save changes"}
              </Button>
              {editingId !== null && (
                <Button type="button" variant="outline" onClick={reset} className="gap-2">
                  <X className="h-4 w-4" /> Cancel
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="h-4 w-4" />
            Goal history
          </CardTitle>
        </CardHeader>
        <CardContent>
          {goals.isPending ? (
            <div className="space-y-2">
              {[0, 1].map((key) => (
                <Skeleton key={key} className="h-16" />
              ))}
            </div>
          ) : goals.isError ? (
            <p className="text-sm text-destructive">{describeError(goals.error)}</p>
          ) : items.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No goals yet. Create one above to start tracking against a target.
            </p>
          ) : (
            <div className="space-y-2">
              {items.map((goal, index) => (
                <div key={goal.id}>
                  {index > 0 && <Separator className="mb-2" />}
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium">{goal.dailyCalories} kcal/day</p>
                        {goal.endDate === null && <Badge variant="secondary">Current</Badge>}
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {format(new Date(`${goal.startDate}T12:00:00`), "d MMM yyyy")} –{" "}
                        {goal.endDate === null
                          ? "ongoing"
                          : format(new Date(`${goal.endDate}T12:00:00`), "d MMM yyyy")}
                        {" · "}P {goal.proteinG}g · C {goal.carbsG}g · F {goal.fatG}g
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        aria-label="Edit goal"
                        onClick={() => startEditing(goal)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-destructive hover:text-destructive"
                        aria-label="Delete goal"
                        disabled={deleteGoal.isPending}
                        onClick={() => handleDelete(goal.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
