import { describe, expect, it } from "vitest";

import { item } from "../test/fixtures";
import { itemsProgress } from "../components/HierarchyTree";
import { formatPercent, formatRollup, percentOf, sumProgress } from "./rollup";

const p = (total_items: number, done_items: number, total_points: number, done_points: number) => ({
  total_items, done_items, total_points, done_points, percent: percentOf({ total_items, done_items, total_points, done_points }),
});

describe("percentOf", () => {
  it("weights by points when any are estimated", () => {
    expect(percentOf({ total_items: 4, done_items: 1, total_points: 16, done_points: 8 })).toBe(50);
  });
  it("falls back to item counts when nothing is estimated", () => {
    expect(percentOf({ total_items: 3, done_items: 1, total_points: 0, done_points: 0 })).toBe(33.3);
  });
  it("is zero for no items", () => {
    expect(percentOf({ total_items: 0, done_items: 0, total_points: 0, done_points: 0 })).toBe(0);
  });
});

describe("sumProgress", () => {
  it("adds children and recomputes the percent (not an average of percents)", () => {
    // 100% of 2 pts + 0% of 18 pts = 10%, not the 50% an average would give.
    const total = sumProgress([p(1, 1, 2, 2), p(3, 0, 18, 0)]);
    expect(total).toEqual({ total_items: 4, done_items: 1, total_points: 20, done_points: 2, percent: 10 });
  });
  it("handles an empty list", () => {
    expect(sumProgress([])).toEqual({ total_items: 0, done_items: 0, total_points: 0, done_points: 0, percent: 0 });
  });
});

describe("itemsProgress", () => {
  it("rolls up a plain item list, treating unestimated items as 0 pts", () => {
    const rollup = itemsProgress([
      item({ id: 1, status: "Done", story_points: 3 }),
      item({ id: 2, status: "Review", story_points: 5 }),
      item({ id: 3, status: "Done", story_points: null }),
    ]);
    expect(rollup).toEqual({ total_items: 3, done_items: 2, total_points: 8, done_points: 3, percent: 37.5 });
  });
});

describe("formatRollup", () => {
  it("formats points, items and percent", () => {
    expect(formatRollup(p(4, 2, 13, 8))).toEqual({ points: "8 / 13 pts", items: "2 / 4 done", percent: "61.5%" });
    expect(formatRollup(p(0, 0, 0, 0))).toEqual({ points: "0 / 0 pts", items: "No items", percent: "0%" });
    expect(formatPercent(100)).toBe("100%");
  });
});
