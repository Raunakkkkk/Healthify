import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import CalorieTrendChart from "./CalorieTrendChart";
import type { CalorieTrendPoint } from "@/types";

const point = (overrides: Partial<CalorieTrendPoint>): CalorieTrendPoint => ({
  date: "2026-08-10",
  calories: 2000,
  proteinG: 100,
  carbsG: 200,
  fatG: 60,
  entryCount: 3,
  calorieTarget: 2400,
  ...overrides,
});

describe("CalorieTrendChart", () => {
  it("publishes every plotted day as a table row", () => {
    render(
      <CalorieTrendChart
        data={[
          point({ date: "2026-08-10", calories: 2000 }),
          point({ date: "2026-08-11", calories: 2600 }),
        ]}
      />,
    );

    const row = screen.getByRole("row", { name: /11 August/i });
    expect(
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual(["2,600 kcal", "2,400 kcal", "3"]);
  });

  it("says a day had no target rather than reporting a target of zero", () => {
    render(<CalorieTrendChart data={[point({ calorieTarget: null })]} />);

    const row = screen.getByRole("row", { name: /10 August/i });
    expect(within(row).getAllByRole("cell")[1]).toHaveTextContent("No target set");
    expect(within(row).getAllByRole("cell")[1]).not.toHaveTextContent("0 kcal");
  });

  it("averages only the days that were logged", () => {
    /*
      2000 and 2400 on two logged days averages 2200. Counting the two empty
      days would give 1100 and describe a normal week as half the intake it
      really was — the summary line is the first thing read, so it must not
      quietly redefine what it is averaging.
    */
    render(
      <CalorieTrendChart
        data={[
          point({ date: "2026-08-10", calories: 2000 }),
          point({ date: "2026-08-11", calories: 2400 }),
          point({ date: "2026-08-12", calories: 0, entryCount: 0 }),
          point({ date: "2026-08-13", calories: 0, entryCount: 0 }),
        ]}
      />,
    );

    expect(screen.getByText(/averaging 2,200 kcal on the 2 days you logged/i)).toBeInTheDocument();
  });

  it("captions the table so the figures are not an unexplained grid", () => {
    render(<CalorieTrendChart data={[point({})]} />);

    expect(
      screen.getByRole("table", { name: /daily calories against the target/i }),
    ).toBeInTheDocument();
  });

  it("shows an empty state instead of an axis with no data", () => {
    render(<CalorieTrendChart data={[]} />);

    expect(screen.getByText(/no days in this range/i)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});
