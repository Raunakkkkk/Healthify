import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import MealTypeSplit from "./MealTypeSplit";
import type { MacroTotals, MealType } from "@/types";

const macros = (calories: number): MacroTotals => ({
  calories,
  proteinG: 0,
  carbsG: 0,
  fatG: 0,
});

const byMeal = (values: Partial<Record<MealType, number>>): Record<MealType, MacroTotals> => ({
  BREAKFAST: macros(values.BREAKFAST ?? 0),
  LUNCH: macros(values.LUNCH ?? 0),
  DINNER: macros(values.DINNER ?? 0),
  SNACK: macros(values.SNACK ?? 0),
});

describe("MealTypeSplit", () => {
  it("lists each meal's calories and share of the day", () => {
    render(
      <MealTypeSplit
        byMealType={byMeal({ BREAKFAST: 400, LUNCH: 800, DINNER: 800 })}
        total={2000}
      />,
    );

    expect(screen.getByText("20%")).toBeInTheDocument();
    expect(screen.getAllByText("40%")).toHaveLength(2);
    expect(screen.getByText("400")).toBeInTheDocument();
  });

  it("omits meals with nothing logged rather than drawing empty slices", () => {
    render(<MealTypeSplit byMealType={byMeal({ LUNCH: 600 })} total={600} />);

    expect(screen.getByText("Lunch")).toBeInTheDocument();
    expect(screen.queryByText("Snack")).not.toBeInTheDocument();
  });

  it("reads out the whole breakdown as text, so the donut needs no hidden table", () => {
    // The legend is the accessible reading: names, figures and shares are all
    // real text, which is why the SVG itself is hidden rather than labelled.
    render(<MealTypeSplit byMealType={byMeal({ DINNER: 700 })} total={700} />);

    const item = screen.getByRole("listitem");
    expect(item).toHaveTextContent("Dinner");
    expect(item).toHaveTextContent("700");
    expect(item).toHaveTextContent("100%");
  });

  it("prompts instead of dividing by zero on an empty day", () => {
    render(<MealTypeSplit byMealType={byMeal({})} total={0} />);

    expect(screen.getByText(/nothing logged today yet/i)).toBeInTheDocument();
    expect(screen.queryByText("NaN%")).not.toBeInTheDocument();
  });
});
