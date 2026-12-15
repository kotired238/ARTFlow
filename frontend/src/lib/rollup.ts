import type { Progress } from "../api/types";

/** Same rule as backend services._progress: points-weighted, else item counts. */
export function percentOf(p: Omit<Progress, "percent">): number {
  let pct = 0;
  if (p.total_points > 0) pct = (100 * p.done_points) / p.total_points;
  else if (p.total_items > 0) pct = (100 * p.done_items) / p.total_items;
  return Math.round(pct * 10) / 10;
}

/** Combine sibling rollups (e.g. all epics) into one total. */
export function sumProgress(list: Progress[]): Progress {
  const total = list.reduce(
    (acc, p) => ({
      total_items: acc.total_items + p.total_items,
      done_items: acc.done_items + p.done_items,
      total_points: acc.total_points + p.total_points,
      done_points: acc.done_points + p.done_points,
    }),
    { total_items: 0, done_items: 0, total_points: 0, done_points: 0 },
  );
  return { ...total, percent: percentOf(total) };
}

export function formatPercent(percent: number): string {
  return `${Number.isInteger(percent) ? percent : percent.toFixed(1)}%`;
}

export function formatRollup(p: Progress): { points: string; items: string; percent: string } {
  return {
    points: `${p.done_points} / ${p.total_points} pts`,
    items: p.total_items === 0 ? "No items" : `${p.done_items} / ${p.total_items} done`,
    percent: formatPercent(p.percent),
  };
}
