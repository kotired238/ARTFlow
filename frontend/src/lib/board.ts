import { WORK_ITEM_STATUSES, type WorkItem, type WorkItemStatus } from "../api/types";

export type Columns = Record<WorkItemStatus, number[]>;

export function byRank(a: WorkItem, b: WorkItem): number {
  return a.rank_order - b.rank_order || a.id - b.id;
}

export function emptyColumns(): Columns {
  return Object.fromEntries(WORK_ITEM_STATUSES.map((s) => [s, []])) as unknown as Columns;
}

/** Item ids per status column, in rank order. */
export function groupByStatus(items: WorkItem[]): Columns {
  const columns = emptyColumns();
  for (const item of [...items].sort(byRank)) columns[item.status].push(item.id);
  return columns;
}

export function columnOf(columns: Columns, id: number): WorkItemStatus | undefined {
  return WORK_ITEM_STATUSES.find((s) => columns[s].includes(id));
}

/** The card directly above `id` in its column, which the move API places it after. */
export function afterIdFor(column: number[], id: number): number | null {
  const index = column.indexOf(id);
  return index > 0 ? (column[index - 1] ?? null) : null;
}

/** True when a drop leaves the item exactly where it was. */
export function isNoopMove(
  items: WorkItem[],
  id: number,
  status: WorkItemStatus,
  afterId: number | null,
): boolean {
  const item = items.find((i) => i.id === id);
  if (!item || item.status !== status) return false;
  return afterIdFor(groupByStatus(items)[status], id) === afterId;
}

/**
 * Optimistic local version of POST /work-items/{id}/move: give the item the new
 * status and a rank directly after `afterId` (or first). The server response
 * replaces this with the authoritative rank.
 */
export function applyLocalMove(
  items: WorkItem[],
  id: number,
  status: WorkItemStatus,
  afterId: number | null,
): WorkItem[] {
  const moving = items.find((i) => i.id === id);
  if (!moving) return items;
  const others = items.filter((i) => i.id !== id).sort(byRank);
  const index = afterId === null ? -1 : others.findIndex((i) => i.id === afterId);
  const prev = index >= 0 ? others[index] : undefined;
  const next = others[index + 1];
  let rank: number;
  if (prev && next) rank = (prev.rank_order + next.rank_order) / 2;
  else if (prev) rank = prev.rank_order + 1000;
  else if (next) rank = next.rank_order - 1000;
  else rank = 1000;
  const moved: WorkItem = { ...moving, status, rank_order: rank };
  const result = [...others.slice(0, index + 1), moved, ...others.slice(index + 1)];
  const strictlyBetween = (!prev || rank > prev.rank_order) && (!next || rank < next.rank_order);
  // Tied neighbours leave no gap: renumber locally (as the server's rebalance does).
  // The board refetches after the move, so these local ranks are short-lived.
  return strictlyBetween ? result : result.map((i, n) => ({ ...i, rank_order: (n + 1) * 1000 }));
}

/** Insert, replace or remove `item` in a board list depending on whether it still belongs. */
export function upsertInBoard(
  items: WorkItem[],
  item: WorkItem,
  teamId: number,
  sprintId: number,
): WorkItem[] {
  const rest = items.filter((i) => i.id !== item.id);
  if (item.team_id !== teamId || item.sprint_id !== sprintId) return rest;
  return [...rest, item].sort(byRank);
}

export function sumPoints(items: WorkItem[]): number {
  return items.reduce((total, i) => total + (i.story_points ?? 0), 0);
}
