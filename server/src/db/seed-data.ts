import type { MealType, Micronutrients } from "@healthify/shared";

/**
 * Foods used by the seed script.
 *
 * Values are per the stated quantity and are realistic rather than precise —
 * the point is that reports, charts and goal comparisons show something
 * plausible on first run, and that micronutrient aggregation has real data with
 * gaps in it (not every food lists every nutrient, which is exactly the shape
 * the report has to handle).
 */
export interface SeedFood {
  foodName: string;
  quantity: number;
  unit: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  micronutrients: Micronutrients;
}

export const SEED_FOODS: Record<MealType, SeedFood[]> = {
  BREAKFAST: [
    {
      foodName: "Masala oats with vegetables",
      quantity: 1,
      unit: "bowl",
      calories: 320,
      proteinG: 11,
      carbsG: 54,
      fatG: 6,
      micronutrients: { fiber_g: 8, iron_mg: 3.2, magnesium_mg: 110, sodium_mg: 420 },
    },
    {
      foodName: "Idli with sambar",
      quantity: 3,
      unit: "pieces",
      calories: 285,
      proteinG: 9,
      carbsG: 52,
      fatG: 4,
      micronutrients: { fiber_g: 5, iron_mg: 1.8, sodium_mg: 640, potassium_mg: 320 },
    },
    {
      foodName: "Scrambled eggs on toast",
      quantity: 2,
      unit: "slices",
      calories: 380,
      proteinG: 21,
      carbsG: 28,
      fatG: 20,
      micronutrients: { cholesterol_mg: 372, vitamin_d_mcg: 2.2, calcium_mg: 90, sodium_mg: 480 },
    },
    {
      foodName: "Greek yoghurt with berries",
      quantity: 200,
      unit: "g",
      calories: 190,
      proteinG: 18,
      carbsG: 22,
      fatG: 3,
      micronutrients: { calcium_mg: 220, sugar_g: 18, vitamin_c_mg: 14, potassium_mg: 280 },
    },
    {
      foodName: "Aloo paratha with curd",
      quantity: 2,
      unit: "pieces",
      calories: 480,
      proteinG: 12,
      carbsG: 62,
      fatG: 20,
      micronutrients: { sodium_mg: 580, calcium_mg: 140, potassium_mg: 420, fiber_g: 4 },
    },
  ],
  LUNCH: [
    {
      foodName: "Rajma chawal",
      quantity: 1,
      unit: "plate",
      calories: 620,
      proteinG: 20,
      carbsG: 98,
      fatG: 14,
      micronutrients: { fiber_g: 13, iron_mg: 4.1, potassium_mg: 760, sodium_mg: 720 },
    },
    {
      foodName: "Grilled chicken salad",
      quantity: 1,
      unit: "bowl",
      calories: 410,
      proteinG: 38,
      carbsG: 18,
      fatG: 21,
      micronutrients: { vitamin_a_mcg: 380, vitamin_c_mg: 42, potassium_mg: 690, sodium_mg: 520 },
    },
    {
      foodName: "Paneer butter masala with roti",
      quantity: 2,
      unit: "rotis",
      calories: 680,
      proteinG: 24,
      carbsG: 58,
      fatG: 38,
      micronutrients: { calcium_mg: 480, sodium_mg: 890, fiber_g: 6, cholesterol_mg: 62 },
    },
    {
      foodName: "Dal tadka with jeera rice",
      quantity: 1,
      unit: "plate",
      calories: 540,
      proteinG: 18,
      carbsG: 86,
      fatG: 13,
      micronutrients: { fiber_g: 10, iron_mg: 3.4, magnesium_mg: 96, sodium_mg: 640 },
    },
    {
      foodName: "Chicken biryani",
      quantity: 1,
      unit: "plate",
      calories: 720,
      proteinG: 32,
      carbsG: 88,
      fatG: 26,
      micronutrients: { sodium_mg: 980, potassium_mg: 540, cholesterol_mg: 88, fiber_g: 4 },
    },
  ],
  DINNER: [
    {
      foodName: "Grilled salmon with vegetables",
      quantity: 180,
      unit: "g",
      calories: 460,
      proteinG: 40,
      carbsG: 14,
      fatG: 26,
      micronutrients: { vitamin_d_mcg: 14.2, potassium_mg: 820, magnesium_mg: 68, sodium_mg: 340 },
    },
    {
      foodName: "Palak paneer with roti",
      quantity: 2,
      unit: "rotis",
      calories: 520,
      proteinG: 23,
      carbsG: 46,
      fatG: 28,
      micronutrients: { iron_mg: 4.8, calcium_mg: 520, vitamin_a_mcg: 640, sodium_mg: 680 },
    },
    {
      foodName: "Vegetable khichdi",
      quantity: 1,
      unit: "bowl",
      calories: 380,
      proteinG: 14,
      carbsG: 62,
      fatG: 9,
      micronutrients: { fiber_g: 9, iron_mg: 2.6, potassium_mg: 480, sodium_mg: 420 },
    },
    {
      foodName: "Chicken curry with brown rice",
      quantity: 1,
      unit: "plate",
      calories: 590,
      proteinG: 36,
      carbsG: 66,
      fatG: 19,
      micronutrients: { sodium_mg: 760, potassium_mg: 620, cholesterol_mg: 94, fiber_g: 6 },
    },
    {
      foodName: "Tofu stir fry with noodles",
      quantity: 1,
      unit: "bowl",
      calories: 470,
      proteinG: 22,
      carbsG: 58,
      fatG: 17,
      micronutrients: { calcium_mg: 340, iron_mg: 3.8, sodium_mg: 940, zinc_mg: 2.4 },
    },
  ],
  SNACK: [
    {
      foodName: "Banana",
      quantity: 1,
      unit: "medium",
      calories: 105,
      proteinG: 1.3,
      carbsG: 27,
      fatG: 0.4,
      micronutrients: { potassium_mg: 422, vitamin_c_mg: 10.3, fiber_g: 3.1, sugar_g: 14.4 },
    },
    {
      foodName: "Roasted almonds",
      quantity: 30,
      unit: "g",
      calories: 174,
      proteinG: 6.4,
      carbsG: 6.1,
      fatG: 15,
      micronutrients: { magnesium_mg: 81, calcium_mg: 76, iron_mg: 1.1, fiber_g: 3.7 },
    },
    {
      foodName: "Masala chai with biscuits",
      quantity: 1,
      unit: "cup",
      calories: 190,
      proteinG: 4,
      carbsG: 28,
      fatG: 7,
      micronutrients: { sugar_g: 18, calcium_mg: 110, sodium_mg: 140 },
    },
    {
      foodName: "Protein shake",
      quantity: 1,
      unit: "scoop",
      calories: 130,
      proteinG: 25,
      carbsG: 4,
      fatG: 1.5,
      micronutrients: { calcium_mg: 160, sodium_mg: 90, potassium_mg: 210 },
    },
    {
      foodName: "Sprouts chaat",
      quantity: 1,
      unit: "bowl",
      calories: 160,
      proteinG: 9,
      carbsG: 26,
      fatG: 2,
      micronutrients: { fiber_g: 7, iron_mg: 2.9, vitamin_c_mg: 22, sodium_mg: 380 },
    },
  ],
};

/** Local wall-clock hour each meal is logged at, so the day has a realistic shape. */
export const MEAL_HOURS: Record<MealType, number> = {
  BREAKFAST: 8,
  LUNCH: 13,
  SNACK: 17,
  DINNER: 20,
};
