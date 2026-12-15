import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";

import type { WorkItem, WorkItemStatus } from "../api/types";
import { sumPoints } from "../lib/board";
import { WorkItemCard } from "./WorkItemCard";

export const columnDroppableId = (status: WorkItemStatus) => `column:${status}`;

const ACCENTS: Record<WorkItemStatus, string> = {
  Backlog: "bg-slate-400",
  Ready: "bg-sky-500",
  "In Progress": "bg-amber-500",
  Review: "bg-violet-500",
  Done: "bg-emerald-500",
};

interface Props {
  status: WorkItemStatus;
  items: WorkItem[];
  featureTitles: Map<number, string>;
  selectedId: number | null;
  onOpen: (id: number) => void;
}

export function BoardColumn({ status, items, featureTitles, selectedId, onOpen }: Props) {
  const { setNodeRef, isOver } = useDroppable({ id: columnDroppableId(status) });

  return (
    <section
      aria-label={`${status} column`}
      className="flex min-h-0 w-72 shrink-0 flex-col rounded-xl bg-slate-200/60"
    >
      <header className="flex items-center justify-between px-3 pb-2 pt-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700">
          <span className={`h-2 w-2 rounded-full ${ACCENTS[status]}`} aria-hidden="true" />
          {status}
          <span className="rounded-full bg-white px-1.5 text-xs font-medium text-slate-500" data-testid={`count-${status}`}>
            {items.length}
          </span>
        </h2>
        <span className="text-xs text-slate-500">{sumPoints(items)} pts</span>
      </header>
      <SortableContext id={columnDroppableId(status)} items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
        <div
          ref={setNodeRef}
          className={`flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto rounded-b-xl px-2 pb-3 transition-colors ${
            isOver ? "bg-indigo-100/60" : ""
          }`}
        >
          {items.map((item) => (
            <WorkItemCard
              key={item.id}
              item={item}
              featureTitle={item.feature_id !== null ? featureTitles.get(item.feature_id) : undefined}
              selected={item.id === selectedId}
              onOpen={onOpen}
            />
          ))}
          {items.length === 0 && (
            <p className="m-auto py-6 text-xs text-slate-400">Drop items here</p>
          )}
        </div>
      </SortableContext>
    </section>
  );
}
