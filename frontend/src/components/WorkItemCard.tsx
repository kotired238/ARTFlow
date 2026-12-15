import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useEffect, useRef, type KeyboardEvent } from "react";

import type { WorkItem } from "../api/types";
import { Avatar, PointsPill, TypeBadge } from "./Badges";

interface CardViewProps {
  item: WorkItem;
  featureTitle?: string;
  overlay?: boolean;
}

/** Visual card body, shared by the sortable card and the drag overlay. */
export function WorkItemCardView({ item, featureTitle, overlay }: CardViewProps) {
  return (
    <div
      className={`rounded-lg border bg-white p-3 text-left shadow-sm transition-shadow ${
        overlay ? "rotate-1 border-indigo-300 shadow-xl" : "border-slate-200 hover:border-slate-300 hover:shadow"
      }`}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <TypeBadge type={item.type} />
        <PointsPill points={item.story_points} />
      </div>
      <p className="text-sm font-medium leading-snug text-slate-900">{item.title}</p>
      {featureTitle && (
        <p className="mt-2 truncate text-[11px] text-slate-500" title={featureTitle}>
          <span className="mr-1 rounded bg-slate-100 px-1 py-0.5 font-medium text-slate-600">Feature</span>
          {featureTitle}
        </p>
      )}
      <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-600">
        {item.assignee ? (
          <>
            <Avatar name={item.assignee} />
            <span className="truncate">{item.assignee}</span>
          </>
        ) : (
          <span className="italic text-slate-400">Unassigned</span>
        )}
      </div>
    </div>
  );
}

interface SortableCardProps {
  item: WorkItem;
  featureTitle?: string;
  selected?: boolean;
  onOpen: (id: number) => void;
}

export function WorkItemCard({ item, featureTitle, selected = false, onOpen }: SortableCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  const nodeRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (selected) nodeRef.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [selected]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      onOpen(item.id);
      return;
    }
    listeners?.onKeyDown?.(event);
  };

  return (
    <div
      ref={(node) => {
        setNodeRef(node);
        nodeRef.current = node;
      }}
      data-selected={selected || undefined}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
      onKeyDown={onKeyDown}
      onClick={() => onOpen(item.id)}
      aria-label={`${item.type}: ${item.title}`}
      data-testid={`card-${item.id}`}
      className={`cursor-grab rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 active:cursor-grabbing ${
        isDragging ? "opacity-40" : ""
      } ${selected ? "ring-2 ring-indigo-500 ring-offset-2 ring-offset-slate-100" : ""}`}
    >
      <WorkItemCardView item={item} featureTitle={featureTitle} />
    </div>
  );
}
