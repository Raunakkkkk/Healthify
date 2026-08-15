import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import StatCards from "./StatCards";
import type { DailySummary, FoodEntryDto, GoalDto } from "@/types";

const entry = (overrides: Partial<FoodEntryDto> = {}): FoodEntryDto => ({
  id: crypto.randomUUID(),
  foodName: "Dal",
  mealType: "LUNCH",
  quantity: 1,
  unit: "bowl",
  calories: 180,
  proteinG: 12,
  carbsG: 27,
  fatG: 2.5,
  micronutrients: {},
  consumedAt: "2026-08-15T07:00:00.000Z",
  source: "MANUAL",
  aiConfidence: null,
  imageId: null,
  createdAt: "2026-08-15T07:00:00.000Z",
  updatedAt: "2026-08-15T07:00:00.000Z",
  ...overrides,
});

const goal: GoalDto = {
  id: crypto.randomUUID(),
  dailyCalories: 2400,
  proteinG: 150,
  carbsG: 300,
  fatG: 80,
  targetWeightKg: null,
  startDate: "2026-08-01",
  endDate: null,
  createdAt: "2026-08-01T00:00:00.000Z",
  updatedAt: "2026-08-01T00:00:00.000Z",
};

const summary = (overrides: Partial<DailySummary> = {}): DailySummary => ({
  date: "2026-08-15",
  timeZone: "Asia/Kolkata",
  goal,
  hasGoal: true,
  consumed: { calories: 1800, proteinG: 90, carbsG: 220, fatG: 55 },
  remainingCalories: 600,
  progress: { calories: 0.75, proteinG: 0.6, carbsG: 0.73, fatG: 0.69 },
  mealsToday: [entry(), entry({ source: "CHAT" }), entry({ source: "AI_IMAGE" })],
  byMealType: {
    BREAKFAST: { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 },
    LUNCH: { calories: 1800, proteinG: 90, carbsG: 220, fatG: 55 },
    DINNER: { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 },
    SNACK: { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  },
  ...overrides,
});

function renderCards(data: DailySummary | undefined) {
  return render(
    <MemoryRouter>
      <StatCards summary={data} />
    </MemoryRouter>,
  );
}

describe("StatCards", () => {
  it("counts only entries the user did not type by hand as AI-logged", () => {
    renderCards(summary());

    expect(screen.getByText("AI-logged entries").previousSibling).toHaveTextContent("2");
  });

  it("shows an em dash rather than a zero when no goal is set", () => {
    // "0 kcal" is a target somebody chose; no target at all is a different
    // fact, and 0% of nothing is not a progress figure.
    renderCards(
      summary({
        goal: null,
        hasGoal: false,
        progress: { calories: null, proteinG: null, carbsG: null, fatG: null },
      }),
    );

    expect(screen.getByText("Calorie target").previousSibling).toHaveTextContent("—");
    expect(screen.getByText("Goal progress").previousSibling).toHaveTextContent("—");
  });

  it("makes the navigable tiles real links, reachable by keyboard", () => {
    renderCards(summary());

    // Previously `<Card onClick>`: invisible to the keyboard, absent from the
    // tab order, and impossible to open in a new tab.
    expect(screen.getByRole("link", { name: /entries today/i })).toHaveAttribute("href", "/meals");
    expect(screen.getByRole("link", { name: /calorie target/i })).toHaveAttribute("href", "/goals");
  });

  it("renders placeholders rather than zeros while loading", () => {
    renderCards(undefined);

    expect(screen.queryByText("Entries today")).not.toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });
});
