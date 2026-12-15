import type { DragEndEvent, DragOverEvent, DragStartEvent } from "@dnd-kit/core";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { WorkItem } from "../api/types";
import { item } from "../test/fixtures";
import { useBoardDnd } from "./useBoardDnd";

// Minimal dnd-kit event shapes: the hook only reads active.id and over.id.
const ev = (activeId: number, overId?: number | string) =>
  ({ active: { id: activeId }, over: overId === undefined ? null : { id: overId } }) as unknown as DragEndEvent &
    DragOverEvent &
    DragStartEvent;

const items: WorkItem[] = [
  item({ id: 1, status: "Backlog", rank_order: 1000 }),
  item({ id: 2, status: "Backlog", rank_order: 2000 }),
  item({ id: 3, status: "Backlog", rank_order: 3000 }),
  item({ id: 4, status: "Ready", rank_order: 1500 }),
];

function setup(list: WorkItem[] = items) {
  const onMove = vi.fn();
  const hook = renderHook(({ data }) => useBoardDnd(data, onMove), { initialProps: { data: list } });
  return { onMove, hook };
}

describe("useBoardDnd", () => {
  it("reorders within a column and reports the card above", () => {
    const { onMove, hook } = setup();
    act(() => hook.result.current.onDragStart(ev(3)));
    act(() => hook.result.current.onDragEnd(ev(3, 1)));
    expect(onMove).toHaveBeenCalledWith({ id: 3, status: "Backlog", after_id: null });
  });

  it("moves down within a column", () => {
    const { onMove, hook } = setup();
    act(() => hook.result.current.onDragStart(ev(1)));
    act(() => hook.result.current.onDragEnd(ev(1, 3)));
    expect(onMove).toHaveBeenCalledWith({ id: 1, status: "Backlog", after_id: 3 });
  });

  it("moves across columns live during drag over, then onto a card", () => {
    const { onMove, hook } = setup();
    act(() => hook.result.current.onDragStart(ev(2)));
    act(() => hook.result.current.onDragOver(ev(2, 4)));
    expect(hook.result.current.columns.Ready).toEqual([2, 4]);
    expect(hook.result.current.columns.Backlog).toEqual([1, 3]);
    act(() => hook.result.current.onDragOver(ev(2, "column:Ready")));
    act(() => hook.result.current.onDragEnd(ev(2, 4)));
    expect(onMove).toHaveBeenCalledWith({ id: 2, status: "Ready", after_id: 4 });
  });

  it("appends to a non-empty column when dropped on its empty space", () => {
    const { onMove, hook } = setup();
    act(() => hook.result.current.onDragStart(ev(2)));
    act(() => hook.result.current.onDragOver(ev(2, "column:Ready")));
    expect(hook.result.current.columns.Ready).toEqual([4, 2]);
    act(() => hook.result.current.onDragEnd(ev(2, "column:Ready")));
    expect(onMove).toHaveBeenCalledWith({ id: 2, status: "Ready", after_id: 4 });
  });

  it("drops into an empty column via the column droppable", () => {
    const { onMove, hook } = setup();
    act(() => hook.result.current.onDragStart(ev(1)));
    act(() => hook.result.current.onDragOver(ev(1, "column:Done")));
    expect(hook.result.current.columns.Done).toEqual([1]);
    act(() => hook.result.current.onDragEnd(ev(1, "column:Done")));
    expect(onMove).toHaveBeenCalledWith({ id: 1, status: "Done", after_id: null });
  });

  it("keeps the dropped arrangement until new items arrive", () => {
    const { hook } = setup();
    act(() => hook.result.current.onDragStart(ev(1)));
    act(() => hook.result.current.onDragOver(ev(1, "column:Done")));
    act(() => hook.result.current.onDragEnd(ev(1, "column:Done")));
    expect(hook.result.current.columns.Done).toEqual([1]);
    expect(hook.result.current.activeId).toBeNull();
    // Server/cache returns the item in its old place (e.g. rollback): board follows the data.
    hook.rerender({ data: [...items] });
    expect(hook.result.current.columns.Done).toEqual([]);
    expect(hook.result.current.columns.Backlog).toEqual([1, 2, 3]);
  });

  it("does nothing when dropped back in place", () => {
    const { onMove, hook } = setup();
    act(() => hook.result.current.onDragStart(ev(2)));
    act(() => hook.result.current.onDragEnd(ev(2, 2)));
    expect(onMove).not.toHaveBeenCalled();
    expect(hook.result.current.columns.Backlog).toEqual([1, 2, 3]);
  });

  it("does nothing when dropped outside any droppable or cancelled", () => {
    const { onMove, hook } = setup();
    act(() => hook.result.current.onDragStart(ev(2)));
    act(() => hook.result.current.onDragOver(ev(2, "column:Review")));
    act(() => hook.result.current.onDragEnd(ev(2)));
    expect(onMove).not.toHaveBeenCalled();
    expect(hook.result.current.columns.Review).toEqual([]);

    act(() => hook.result.current.onDragStart(ev(2)));
    act(() => hook.result.current.onDragOver(ev(2, "column:Review")));
    act(() => hook.result.current.onDragCancel());
    expect(hook.result.current.columns.Backlog).toEqual([1, 2, 3]);
  });
});
