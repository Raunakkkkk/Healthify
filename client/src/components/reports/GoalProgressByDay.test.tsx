import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import GoalProgressByDay from "./GoalProgressByDay";
import type { GoalComparison, MacroTotals } from "@/types";

const totals = (calories: number): MacroTotals => ({
  calories,
  proteinG: 0,
  carbsG: 0,
  fatG: 0,
});

const comparison = (daily: GoalComparison["daily"]): GoalComparison => ({
  daily,
  averages: totals(0),
  targets: totals(2400),
  progress: { calories: null, proteinG: null, carbsG: null, fatG: null },
});

function renderTable(data: GoalComparison | undefined) {
  return render(
    <MemoryRouter>
      <GoalProgressByDay data={data} />
    </MemoryRouter>,
  );
}

describe("GoalProgressByDay", () => {
  it("compares each day against the target in force on that day", () => {
    /*
      The whole reason this is per-day rather than against today's goal: the
      target changed on the 11th, and the 10th must still be measured against
      the 2200 that was really set then.
    */
    renderTable(
      comparison([
        { date: "2026-08-10", actual: totals(2300), target: totals(2200) },
        { date: "2026-08-11", actual: totals(2300), target: totals(2400) },
      ]),
    );

    const first = screen.getByRole("row", { name: /Mon/i });
    expect(
      within(first)
        .getAllByRole("cell")
        .map((c) => c.textContent),
    ).toEqual(["", "2300", "2200", "+100"]);

    const second = screen.getByRole("row", { name: /Tue/i });
    expect(
      within(second)
        .getAllByRole("cell")
        .map((c) => c.textContent),
    ).toEqual(["", "2300", "2400", "-100"]);
  });

  it("shows an em dash, not a zero, for a day no goal covered", () => {
    renderTable(comparison([{ date: "2026-08-10", actual: totals(1800), target: null }]));

    const cells = within(screen.getByRole("row", { name: /Mon/i })).getAllByRole("cell");
    expect(cells[2]).toHaveTextContent("—");
    expect(cells[3]).toHaveTextContent("—");
  });

  it("renders nothing at all when there are no days", () => {
    const { container } = renderTable(comparison([]));

    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when the comparison has not loaded", () => {
    const { container } = renderTable(undefined);

    expect(container).toBeEmptyDOMElement();
  });
});
