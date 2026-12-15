import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type KeyboardCode,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { useMemo } from "react";

import { errorMessage, useBoardItems, useMoveWorkItem } from "../api/hooks";
import { WORK_ITEM_STATUSES, type Feature, type WorkItem } from "../api/types";
import { useBoardDnd } from "../lib/useBoardDnd";
import { BoardColumn } from "./BoardColumn";
import { WorkItemCardView } from "./WorkItemCard";

// Space picks up / drops a card; Enter is reserved for opening it.
const KEYBOARD_CODES = {
  start: ["Space"] as KeyboardCode[],
  cancel: ["Escape"] as KeyboardCode[],
  end: ["Space"] as KeyboardCode[],
};

interface Props {
  teamId: number;
  sprintId: number;
  features: Feature[];
  selectedId?: number | null;
  onOpen: (id: number) => void;
}

export function Board({ teamId, sprintId, features, selectedId = null, onOpen }: Props) {
  const query = useBoardItems(teamId, sprintId);
  const move = useMoveWorkItem(teamId, sprintId);
  const items = useMemo(() => query.data ?? [], [query.data]);
  const dnd = useBoardDnd(items, (request) => move.mutate(request));

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, keyboardCodes: KEYBOARD_CODES }),
  );

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const featureTitles = useMemo(() => new Map(features.map((f) => [f.id, f.title])), [features]);
  const activeItem = dnd.activeId !== null ? byId.get(dnd.activeId) : undefined;

  if (query.isPending) {
    return <p className="p-8 text-sm text-slate-500">Loading board…</p>;
  }
  if (query.isError) {
    return (
      <div role="alert" className="m-8 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <p>Could not load work items: {errorMessage(query.error)}</p>
        <button type="button" onClick={() => void query.refetch()} className="mt-2 font-medium underline">
          Retry
        </button>
      </div>
    );
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={dnd.onDragStart}
      onDragOver={dnd.onDragOver}
      onDragEnd={dnd.onDragEnd}
      onDragCancel={dnd.onDragCancel}
    >
      <div className="flex min-h-0 flex-1 gap-4 overflow-x-auto p-4" data-testid="board">
        {WORK_ITEM_STATUSES.map((status) => (
          <BoardColumn
            key={status}
            status={status}
            items={dnd.columns[status].map((id) => byId.get(id)).filter((i): i is WorkItem => !!i)}
            featureTitles={featureTitles}
            selectedId={selectedId}
            onOpen={onOpen}
          />
        ))}
      </div>
      <DragOverlay dropAnimation={{ duration: 180, easing: "ease-out" }}>
        {activeItem ? (
          <WorkItemCardView
            item={activeItem}
            featureTitle={activeItem.feature_id !== null ? featureTitles.get(activeItem.feature_id) : undefined}
            overlay
          />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
