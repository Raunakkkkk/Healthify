import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import ChartCard from "./ChartCard";

const table = {
  caption: "Calories per day",
  columns: ["Day", "Calories", "Target"],
  rows: [
    { key: "a", header: "Monday", cells: ["2,000 kcal", "2,400 kcal"] },
    { key: "b", header: "Tuesday", cells: ["2,600 kcal", "2,400 kcal"] },
  ],
};

describe("ChartCard", () => {
  it("publishes the plotted figures as a real, navigable table", () => {
    /*
      The point of the whole approach: a screen-reader user gets the numbers,
      row by row and column by column, rather than an `aria-label` announcing
      that a picture of them exists.
    */
    render(
      <ChartCard title="Calorie trend" table={table}>
        <svg />
      </ChartCard>,
    );

    const rendered = screen.getByRole("table", { name: "Calories per day" });
    const row = within(rendered).getByRole("row", { name: /Tuesday/ });

    expect(within(row).getByRole("rowheader")).toHaveTextContent("Tuesday");
    expect(
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual(["2,600 kcal", "2,400 kcal"]);
  });

  it("names every column so a cell is never an unlabelled number", () => {
    render(
      <ChartCard title="Calorie trend" table={table}>
        <svg />
      </ChartCard>,
    );

    expect(screen.getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
      "Day",
      "Calories",
      "Target",
    ]);
  });

  it("hides the plot from assistive technology", () => {
    // Recharts emits dozens of unlabelled paths; letting a reader walk them
    // produces noise that obstructs reaching the table.
    const { container } = render(
      <ChartCard title="Calorie trend" table={table}>
        <svg data-testid="plot" />
      </ChartCard>,
    );

    expect(container.querySelector('[aria-hidden="true"]')).toContainElement(
      screen.getByTestId("plot"),
    );
  });

  it("replaces both the plot and the table when there is nothing to show", () => {
    render(
      <ChartCard title="Calorie trend" table={table} empty={<p>No data yet</p>}>
        <svg data-testid="plot" />
      </ChartCard>,
    );

    expect(screen.getByText("No data yet")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByTestId("plot")).not.toBeInTheDocument();
  });

  it("renders a chart with no tabular form at all", () => {
    render(
      <ChartCard title="Something" table={null}>
        <svg data-testid="plot" />
      </ChartCard>,
    );

    expect(screen.getByTestId("plot")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});
