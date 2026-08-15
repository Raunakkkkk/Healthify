import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import MicronutrientTable from "./MicronutrientTable";
import type { MicronutrientKey, MicronutrientTotal } from "@/types";

const row = (
  key: MicronutrientKey,
  label: string,
  unit: string,
  dailyAverage: number,
): MicronutrientTotal => ({ key, label, unit, total: dailyAverage * 7, dailyAverage });

describe("MicronutrientTable", () => {
  it("separates nutrients to reach from limits to stay under", () => {
    /*
      The two groups must not be mixed. In one list green means "you got there"
      on the iron row and "you stayed under" on the sodium row directly beneath,
      so the same colour carries opposite meanings and 120% is an achievement
      above and a warning below.
    */
    render(
      <MicronutrientTable
        data={[row("iron_mg", "Iron", "mg", 14), row("sodium_mg", "Sodium", "mg", 1800)]}
      />,
    );

    const toReach = screen.getByRole("region", { name: /aim to reach/i });
    const toAvoid = screen.getByRole("region", { name: /stay under/i });

    expect(within(toReach).getByText("Iron")).toBeInTheDocument();
    expect(within(toAvoid).getByText("Sodium")).toBeInTheDocument();
    expect(within(toReach).queryByText("Sodium")).not.toBeInTheDocument();
  });

  it("reports an exceeded limit in full rather than clamping the figure", () => {
    // 6900 mg against a 2300 mg ceiling. The bar cannot render past its own
    // width, but flattening the number too would make triple the limit look
    // identical to sitting exactly on it.
    render(<MicronutrientTable data={[row("sodium_mg", "Sodium", "mg", 6900)]} />);

    expect(screen.getByText("300%")).toBeInTheDocument();
  });

  it("exposes each bar's value to assistive technology", () => {
    render(<MicronutrientTable data={[row("vitamin_c_mg", "Vitamin C", "mg", 45)]} />);

    const meter = screen.getByRole("meter", { name: /vitamin c/i });
    expect(meter).toHaveAttribute("aria-valuenow", "50");
    expect(meter).toHaveAccessibleName(/reference intake/i);
  });

  it("calls a ceiling a limit, not a reference intake", () => {
    render(<MicronutrientTable data={[row("sugar_g", "Sugar", "g", 30)]} />);

    expect(screen.getByRole("meter", { name: /sugar/i })).toHaveAccessibleName(/daily limit/i);
  });

  it("hides nutrients that were never logged", () => {
    render(
      <MicronutrientTable
        data={[
          row("iron_mg", "Iron", "mg", 14),
          { key: "zinc_mg", label: "Zinc", unit: "mg", total: 0, dailyAverage: 0 },
        ]}
      />,
    );

    expect(screen.getByText("Iron")).toBeInTheDocument();
    expect(screen.queryByText("Zinc")).not.toBeInTheDocument();
  });

  it("explains the empty case rather than rendering a blank card", () => {
    render(<MicronutrientTable data={[]} />);

    expect(screen.getByText(/no micronutrient data yet/i)).toBeInTheDocument();
  });
});
