import { describe, expect, it } from "vitest";

import { item } from "../test/fixtures";
import { afterIdFor, applyLocalMove, groupByStatus, isNoopMove, sumPoints, upsertInBoard } from "./board";

const items = [
  item({ id: 1, rank_order: 3000 }),
  item({ id: 2, rank_order: 1000 }),
  item({ id: 3, rank_order: 2000, status: "Done" }),
  item({ id: 4, rank_order: 2000 }), // tie with 3 on rank, different column
  item({ id: 5, rank_order: 1000, status: "Review" }),
];

describe("groupByStatus", () => {
  it("groups ids by status in rank order, with empty columns present", () => {
    const columns = groupByStatus(items);
    expect(columns.Backlog).toEqual([2, 4, 1]);
    expect(columns.Done).toEqual([3]);
    expect(columns.Review).toEqual([5]);
    expect(columns.Ready).toEqual([]);
    expect(columns["In Progress"]).toEqual([]);
  });

  it("breaks rank ties by id", () => {
    const tied = [item({ id: 9, rank_order: 5 }), item({ id: 8, rank_order: 5 })];
    expect(groupByStatus(tied).Backlog).toEqual([8, 9]);
  });
});

describe("afterIdFor", () => {
  it("returns the card above, or null at the top", () => {
    expect(afterIdFor([2, 4, 1], 2)).toBeNull();
    expect(afterIdFor([2, 4, 1], 4)).toBe(2);
    expect(afterIdFor([2, 4, 1], 1)).toBe(4);
    expect(afterIdFor([7], 7)).toBeNull();
    expect(afterIdFor([], 7)).toBeNull();
  });
});

describe("isNoopMove", () => {
  it("detects drops that leave the item in place", () => {
    expect(isNoopMove(items, 4, "Backlog", 2)).toBe(true);
    expect(isNoopMove(items, 2, "Backlog", null)).toBe(true);
    expect(isNoopMove(items, 4, "Backlog", null)).toBe(false);
    expect(isNoopMove(items, 4, "Ready", 2)).toBe(false);
    expect(isNoopMove(items, 999, "Backlog", null)).toBe(false);
  });
});

describe("applyLocalMove", () => {
  it("reorders within a column", () => {
    const next = applyLocalMove(items, 1, "Backlog", null);
    expect(groupByStatus(next).Backlog).toEqual([1, 2, 4]);
    expect(next.find((i) => i.id === 1)!.rank_order).toBeLessThan(1000);
  });

  it("moves across columns, placing after the given card", () => {
    const next = applyLocalMove(items, 1, "Done", 3);
    const columns = groupByStatus(next);
    expect(columns.Backlog).toEqual([2, 4]);
    expect(columns.Done).toEqual([3, 1]);
    expect(next.find((i) => i.id === 1)!.status).toBe("Done");
  });

  it("moves into an empty column", () => {
    const next = applyLocalMove(items, 2, "Ready", null);
    expect(groupByStatus(next).Ready).toEqual([2]);
  });

  it("places between tied neighbours by renumbering", () => {
    // 2 and 5 share rank 1000, so no midpoint fits between them.
    const next = applyLocalMove(items, 1, "Backlog", 2);
    expect(groupByStatus(next).Backlog).toEqual([2, 1, 4]);
    const ranks = next.map((i) => i.rank_order);
    expect(new Set(ranks).size).toBe(ranks.length);
  });

  it("uses a midpoint rank when there is a gap", () => {
    const spaced = [item({ id: 1, rank_order: 1000 }), item({ id: 2, rank_order: 2000 }), item({ id: 3, rank_order: 3000 })];
    const next = applyLocalMove(spaced, 3, "Backlog", 1);
    expect(next.find((i) => i.id === 3)!.rank_order).toBe(1500);
    expect(next.find((i) => i.id === 2)!.rank_order).toBe(2000); // others untouched
  });

  it("does not mutate the input and ignores unknown ids", () => {
    const copy = structuredClone(items);
    applyLocalMove(items, 1, "Done", null);
    expect(items).toEqual(copy);
    expect(applyLocalMove(items, 999, "Done", null)).toBe(items);
  });
});

describe("upsertInBoard", () => {
  it("replaces, inserts in rank order, or removes when the item leaves the board", () => {
    const board = [item({ id: 1, rank_order: 1000 }), item({ id: 2, rank_order: 2000 })];
    expect(upsertInBoard(board, item({ id: 1, rank_order: 3000 }), 1, 2).map((i) => i.id)).toEqual([2, 1]);
    expect(upsertInBoard(board, item({ id: 3, rank_order: 1500 }), 1, 2).map((i) => i.id)).toEqual([1, 3, 2]);
    expect(upsertInBoard(board, item({ id: 1, sprint_id: null }), 1, 2).map((i) => i.id)).toEqual([2]);
    expect(upsertInBoard(board, item({ id: 1, team_id: 2 }), 1, 2).map((i) => i.id)).toEqual([2]);
  });
});

describe("sumPoints", () => {
  it("treats unestimated items as zero", () => {
    expect(sumPoints([item({ id: 1, story_points: 5 }), item({ id: 2, story_points: null })])).toBe(5);
    expect(sumPoints([])).toBe(0);
  });
});
