import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MacroBreakdownChart from "./MacroBreakdownChart";
import type { DailyTotals } from "@/types";

/**
 * These assert on the chart's accessible table, not on its SVG.
 *
 * `ResponsiveContainer` measures its parent, and jsdom reports every element as
 * zero by zero, so recharts renders no plot at all in this environment. That
 * would make an SVG-based assertion either impossible or a test of a mock.
 *
 * The table is the better target anyway: it carries exactly the numbers the
 * plot is drawn from, so a bug in the maths fails here — and it is real output
 * that a screen-reader user depends on, so these double as accessibility tests.
 */

const day = (overrides: Partial<DailyTotals>): DailyTotals => ({
  date: "2026-08-10",
  calories: 0,
  proteinG: 0,
  carbsG: 0,
  fatG: 0,
  entryCount: 1,
  ...overrides,
});

function cellsOf(rowHeader: RegExp | string) {
  const row = screen.getByRole("row", { name: new RegExp(rowHeader, "i") });
  return within(row)
    .getAllByRole("cell")
    .map((cell) => cell.textContent);
}

describe("MacroBreakdownChart", () => {
  it("lists grams per day by default", () => {
    render(
      <MacroBreakdownChart
        data={[day({ date: "2026-08-10", proteinG: 30, carbsG: 40, fatG: 10 })]}
      />,
    );

    expect(cellsOf("10 August")).toEqual(["30 g", "40 g", "10 g"]);
  });

  it("converts to share of energy using the Atwater factors, not raw mass", async () => {
    const user = userEvent.setup();
    // 30 g protein = 120 kcal, 40 g carbs = 160 kcal, 20 g fat = 180 kcal.
    // By mass fat is the smallest of the three; by energy it is the largest,
    // which is the whole reason the split cannot be computed from grams.
    render(<MacroBreakdownChart data={[day({ proteinG: 30, carbsG: 40, fatG: 20 })]} />);

    await user.click(screen.getByRole("radio", { name: /% split/i }));

    // 120 / 460 = 26%, 160 / 460 = 35%, 180 / 460 = 39%.
    expect(cellsOf("10 August")).toEqual(["26%", "35%", "39%"]);
  });

  it("does not divide by zero on a day with no macros", async () => {
    const user = userEvent.setup();
    render(
      <MacroBreakdownChart
        data={[
          day({ proteinG: 20, carbsG: 20, fatG: 5 }),
          day({ date: "2026-08-11", entryCount: 0 }),
        ]}
      />,
    );

    await user.click(screen.getByRole("radio", { name: /% split/i }));

    expect(cellsOf("11 August")).toEqual(["0%", "0%", "0%"]);
  });

  it("shows an empty state rather than a chart of zeros when nothing is logged", () => {
    render(<MacroBreakdownChart data={[day({ entryCount: 0 })]} />);

    expect(screen.getByText(/no macros logged yet/i)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("describes the units currently plotted, and updates when they change", async () => {
    const user = userEvent.setup();
    render(<MacroBreakdownChart data={[day({ proteinG: 30, carbsG: 40, fatG: 10 })]} />);

    expect(screen.getByText(/grams of each macronutrient/i)).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: /% split/i }));

    expect(screen.getByText(/share of each day's energy/i)).toBeInTheDocument();
  });

  it("marks the active unit for assistive technology, not only visually", async () => {
    const user = userEvent.setup();
    render(<MacroBreakdownChart data={[day({ proteinG: 10 })]} />);

    expect(screen.getByRole("radio", { name: /grams/i })).toBeChecked();

    await user.click(screen.getByRole("radio", { name: /% split/i }));

    expect(screen.getByRole("radio", { name: /% split/i })).toBeChecked();
    expect(screen.getByRole("radio", { name: /grams/i })).not.toBeChecked();
  });
});
