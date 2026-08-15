import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { ChevronLeft } from "lucide-react";
import ImageUpload from "./ImageUpload";
import ExtractionBanner from "./ExtractionBanner";
import FoodEntryFields from "./FoodEntryFields";
import FoodSearchStep from "./FoodSearchStep";
import { useFoodEntryForm } from "@/features/useFoodEntryForm";
import type { FoodEntryDto, MealType } from "@/types";

interface Props {
  open: boolean;
  onClose: () => void;
  defaultMeal?: MealType;
  editEntry?: FoodEntryDto | null;
}

const DESCRIPTIONS = {
  search: "Search common foods, scan a photo, or enter it manually.",
  photo: "Upload a nutrition label or a photo of your meal.",
  manual: "Check the values and save.",
} as const;

/**
 * The meal dialog: a shell over three steps and one hook.
 *
 * This was a single 462-line component holding form state, search state,
 * extraction state, validation, two mutations and the markup for all three
 * steps. The behaviour now lives in `useFoodEntryForm`, the steps are their own
 * components, and what is left is the routing between them — which is all this
 * file should ever have been about.
 */
export default function FoodEntryForm({
  open,
  onClose,
  defaultMeal = "BREAKFAST",
  editEntry,
}: Props) {
  const entry = useFoodEntryForm({ editEntry, defaultMeal, onSaved: onClose });

  // Editing skips straight to the fields: the meal already exists, so there is
  // nothing to search for and no photo to scan.
  const step = entry.isEditing ? "manual" : entry.mode;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{entry.isEditing ? "Edit entry" : "Log food"}</DialogTitle>
          <DialogDescription>{DESCRIPTIONS[step]}</DialogDescription>
        </DialogHeader>

        {step === "photo" ? (
          <ImageUpload onExtracted={entry.applyExtraction} onCancel={entry.backToSearch} />
        ) : step === "search" ? (
          <FoodSearchStep
            onSelect={entry.selectFood}
            onPhoto={() => entry.setMode("photo")}
            onManual={() => entry.setMode("manual")}
          />
        ) : (
          <form onSubmit={entry.submit} className="space-y-4">
            {!entry.isEditing && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="-ml-2 gap-1"
                onClick={entry.backToSearch}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden /> Back to search
              </Button>
            )}

            {/*
              Above the fields, not below them: the user must know these numbers
              are unverified before they read them, not after.
            */}
            {entry.extracted !== null && (
              <ExtractionBanner
                extraction={entry.extracted.extraction}
                provider={entry.extracted.provider}
              />
            )}

            <FoodEntryFields form={entry.form} errors={entry.errors} setField={entry.setField} />

            <DialogFooter className="gap-2 sm:gap-0">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={entry.isPending}>
                {entry.isPending ? "Saving…" : entry.isEditing ? "Save changes" : "Log food"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
