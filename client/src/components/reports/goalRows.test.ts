import { describe, expect, it } from "vitest";
import { buildGoalRows } from "./goalRows";
import type { MacroTotals } from "@/types";

const actuals: MacroTotals = { calories: 2100, proteinG: 120, carbsG: 250, fatG: 70 };
const targets: MacroTotals = { calories: 2400, proteinG: 150, carbsG: 300, fatG: 80 };

describe("buildGoalRows", () => {
  it("expresses each measure as a percentage of its own target", () => {
    const rows = buildGoalRows(actuals, targets);

    expect(rows.map((row) => [row.key, Math.round(row.percent)])).toEqual([
      ["calories", 88],
      ["proteinG", 80],
      ["carbsG", 83],
      ["fatG", 88],
    ]);
  });

  it("puts every measure on a comparable scale regardless of unit magnitude", () => {
    // The point of the normalisation: 2100 kcal and 70 g are wildly different
    // numbers that happen to represent the same progress, and the chart must
    // draw them at the same length.
    const rows = buildGoalRows(actuals, targets);
    const calories = rows.find((row) => row.key === "calories");
    const fat = rows.find((row) => row.key === "fatG");

    expect(calories?.percent).toBeCloseTo(fat?.percent ?? 0, 5);
  });

  it("reports overshoot rather than clamping at 100", () => {
    const rows = buildGoalRows({ ...actuals, calories: 3000 }, targets);

    expect(rows[0]?.percent).toBeCloseTo(125, 5);
  });

  it("yields zero rather than Infinity for a target of zero", () => {
    const rows = buildGoalRows(actuals, { ...targets, fatG: 0 });
    const fat = rows.find((row) => row.key === "fatG");

    expect(fat?.percent).toBe(0);
    expect(Number.isFinite(fat?.percent)).toBe(true);
  });

  it("formats calories and macros in their own units", () => {
    const rows = buildGoalRows(actuals, targets);

    expect(rows[0]?.format(2100)).toContain("kcal");
    expect(rows[1]?.format(120)).toContain("g");
  });
});
