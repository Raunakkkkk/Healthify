import { describe, expect, it } from "vitest";
import { buildGoalRows, goalAxisUpperBound } from "./goalRows";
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

describe("goalAxisUpperBound", () => {
  it("is a round number, because it is drawn as a tick label", () => {
    // The reported bug: the floor of 110 times the 1.08 headroom is
    // 118.80000000000001 in binary floating point, and the axis printed every
    // one of those digits.
    const bound = goalAxisUpperBound(buildGoalRows(actuals, targets));

    expect(bound).toBe(120);
    expect(String(bound)).not.toMatch(/\./);
  });

  it("never rounds down past the longest bar", () => {
    // Rounding is for the label; clipping a bar would be a worse bug than the
    // one being fixed.
    const rows = buildGoalRows({ ...actuals, calories: 4000 }, targets);
    const longest = Math.max(...rows.map((row) => row.percent));

    expect(goalAxisUpperBound(rows)).toBeGreaterThan(longest);
  });

  it("keeps headroom past the target rule when everything is under target", () => {
    const rows = buildGoalRows({ calories: 100, proteinG: 5, carbsG: 5, fatG: 2 }, targets);

    expect(goalAxisUpperBound(rows)).toBeGreaterThan(100);
  });
});
