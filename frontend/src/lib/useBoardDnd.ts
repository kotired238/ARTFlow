import type { DragEndEvent, DragOverEvent, DragStartEvent, UniqueIdentifier } from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";
import { useCallback, useEffect, useMemo, useState } from "react";

import { WORK_ITEM_STATUSES, type WorkItem, type WorkItemStatus } from "../api/types";
import { afterIdFor, columnOf, groupByStatus, isNoopMove, type Columns } from "./board";

export interface MoveRequest {
  id: number;
  status: WorkItemStatus;
  after_id: number | null;
}

const COLUMN_PREFIX = "column:";

function containerFor(columns: Columns, id: UniqueIdentifier): WorkItemStatus | undefined {
  if (typeof id === "string" && id.startsWith(COLUMN_PREFIX)) {
    const status = id.slice(COLUMN_PREFIX.length);
    return WORK_ITEM_STATUSES.find((s) => s === status);
  }
  return columnOf(columns, Number(id));
}

/**
 * Multi-column drag state. While dragging, `columns` is a local arrangement so
 * cards can move between columns live; on drop it resolves to one move request.
 */
export function useBoardDnd(items: WorkItem[], onMove: (move: MoveRequest) => void) {
  const base = useMemo(() => groupByStatus(items), [items]);
  const [dragColumns, setDragColumns] = useState<Columns | null>(null);
  const [activeId, setActiveId] = useState<number | null>(null);
  const columns = dragColumns ?? base;

  // After a drop the final arrangement is held until the (optimistically
  // updated) items arrive, so the card never snaps back for a frame.
  useEffect(() => {
    if (activeId === null) setDragColumns(null);
  }, [items]);

  const onDragStart = useCallback(
    ({ active }: DragStartEvent) => {
      setActiveId(Number(active.id));
      setDragColumns(base);
    },
    [base],
  );

  const onDragOver = useCallback(({ active, over }: DragOverEvent) => {
    if (!over) return;
    setDragColumns((current) => {
      if (!current) return current;
      const from = containerFor(current, active.id);
      const to = containerFor(current, over.id);
      if (!from || !to || from === to) return current;
      const id = Number(active.id);
      const target = current[to];
      const overIndex = target.indexOf(Number(over.id));
      // Entering a column over a card takes that card's slot (the sortable
      // strategy shows the placeholder there); over the column's empty space
      // appends to the end.
      const insertAt = overIndex >= 0 ? overIndex : target.length;
      return {
        ...current,
        [from]: current[from].filter((x) => x !== id),
        [to]: [...target.slice(0, insertAt), id, ...target.slice(insertAt)],
      };
    });
  }, []);

  const reset = useCallback(() => {
    setActiveId(null);
    setDragColumns(null);
  }, []);

  const onDragEnd = useCallback(
    ({ active, over }: DragEndEvent) => {
      const current = dragColumns ?? base;
      const id = Number(active.id);
      const status = over ? containerFor(current, active.id) : undefined;
      if (!over || !status) return reset();
      let column = current[status];
      const overIndex = column.indexOf(Number(over.id));
      const activeIndex = column.indexOf(id);
      if (overIndex >= 0 && activeIndex >= 0 && overIndex !== activeIndex) {
        column = arrayMove(column, activeIndex, overIndex);
      }
      const afterId = afterIdFor(column, id);
      if (isNoopMove(items, id, status, afterId)) return reset();
      setActiveId(null);
      setDragColumns({ ...current, [status]: column });
      onMove({ id, status, after_id: afterId });
    },
    [base, dragColumns, items, onMove, reset],
  );

  return { columns, activeId, onDragStart, onDragOver, onDragEnd, onDragCancel: reset };
}
