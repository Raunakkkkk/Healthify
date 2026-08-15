/**
 * Client-only types.
 *
 * Everything describing the API — entries, goals, reports, users, pagination —
 * comes from `@healthify/shared` and is re-exported here so components have one
 * import path. Nothing that crosses the wire should be declared in this file:
 * a hand-written copy is exactly how the client and server drift apart.
 */
export type {
  CalorieTrendPoint,
  DailySummary,
  ExtractionResultDto,
  NutritionExtraction,
  DailyTotals,
  EntrySource,
  FoodEntryCreate,
  FoodEntryDto,
  FoodEntryUpdate,
  GoalComparison,
  GoalCreate,
  GoalDto,
  GoalUpdate,
  MacroTotals,
  MealType,
  MicronutrientKey,
  MicronutrientTotal,
  Micronutrients,
  Page,
  UserDto,
} from "@healthify/shared";

/** Ranges offered by the reports and meals date pickers. */
export type RangeMode = "day" | "week" | "month" | "quarter";

/** A nutrition reading the AI returned, before the user accepts it. */
export interface ExtractedFood {
  name: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  quantity: number;
  unit: string;
}

export interface ExtractionResult {
  imageId: string | null;
  imageUrl: string | null;
  foods: ExtractedFood[];
  confidence: number;
  extractionType: "LABEL" | "ESTIMATE";
  notes: string;
}
