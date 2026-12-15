import { useEffect, useRef, type MouseEvent } from "react";

import type { Sprint, Team, WorkItem } from "../api/types";
import { PointsPill, TypeBadge } from "./Badges";

interface Props {
  items: WorkItem[];
  teams: Map<number, Team>;
  sprints: Map<number, Sprint>;
  featureTitles: Map<number, string>;
  checked: Set<number>;
  onToggle: (id: number, index: number, range: boolean) => void;
  onToggleAll: () => void;
  selectedId: number | null;
  onOpen: (id: number) => void;
}

const STATUS_STYLES: Record<WorkItem["status"], string> = {
  Backlog: "bg-slate-100 text-slate-700",
  Ready: "bg-sky-100 text-sky-800",
  "In Progress": "bg-amber-100 text-amber-800",
  Review: "bg-violet-100 text-violet-800",
  Done: "bg-emerald-100 text-emerald-800",
};

export function BacklogTable(props: Props) {
  const { items, checked } = props;
  const headerRef = useRef<HTMLInputElement>(null);
  const allChecked = items.length > 0 && items.every((i) => checked.has(i.id));
  const someChecked = !allChecked && items.some((i) => checked.has(i.id));

  useEffect(() => {
    if (headerRef.current) headerRef.current.indeterminate = someChecked;
  }, [someChecked]);

  return (
    <table className="w-full table-fixed border-separate border-spacing-0 text-sm">
      <thead className="sticky top-0 z-10 bg-slate-100 text-left text-[11px] uppercase tracking-wide text-slate-500">
        <tr>
          <th className="w-9 border-b border-slate-200 px-2 py-2">
            <input
              ref={headerRef}
              type="checkbox"
              aria-label="Select all visible items"
              checked={allChecked}
              onChange={props.onToggleAll}
              disabled={items.length === 0}
            />
          </th>
          <th className="w-20 border-b border-slate-200 px-2 py-2">Type</th>
          <th className="border-b border-slate-200 px-2 py-2">Title</th>
          <th className="w-24 border-b border-slate-200 px-2 py-2">Team</th>
          <th className="w-32 border-b border-slate-200 px-2 py-2">Sprint</th>
          <th className="w-24 border-b border-slate-200 px-2 py-2">Status</th>
          <th className="w-20 border-b border-slate-200 px-2 py-2">Pts</th>
          <th className="w-32 border-b border-slate-200 px-2 py-2">Assignee</th>
        </tr>
      </thead>
      <tbody>
        {items.map((item, index) => (
          <Row key={item.id} item={item} index={index} {...props} />
        ))}
      </tbody>
    </table>
  );
}

function Row({ item, index, teams, sprints, featureTitles, checked, onToggle, selectedId, onOpen }: Props & { item: WorkItem; index: number }) {
  const ref = useRef<HTMLTableRowElement>(null);
  const selected = item.id === selectedId;
  const isChecked = checked.has(item.id);

  useEffect(() => {
    if (selected) ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [selected]);

  const feature = item.feature_id !== null ? featureTitles.get(item.feature_id) : undefined;
  const sprint = item.sprint_id !== null ? sprints.get(item.sprint_id) : undefined;

  return (
    <tr
      ref={ref}
      data-testid={`row-${item.id}`}
      data-selected={selected || undefined}
      aria-selected={isChecked}
      onClick={() => onOpen(item.id)}
      className={`cursor-pointer ${isChecked ? "bg-indigo-50" : "bg-white hover:bg-slate-50"} ${
        selected ? "outline outline-2 -outline-offset-2 outline-indigo-500" : ""
      }`}
    >
      <td className="border-b border-slate-100 px-2 py-2" onClick={(e) => e.stopPropagation()}>
        <input
          type="checkbox"
          aria-label={`Select ${item.title}`}
          checked={isChecked}
          onChange={() => undefined}
          onClick={(e: MouseEvent<HTMLInputElement>) => onToggle(item.id, index, e.shiftKey)}
        />
      </td>
      <td className="border-b border-slate-100 px-2 py-2">
        <TypeBadge type={item.type} />
      </td>
      <td className="border-b border-slate-100 px-2 py-2">
        <p className="truncate font-medium text-slate-900" title={item.title}>
          {item.title}
        </p>
        {feature && <p className="truncate text-[11px] text-slate-500">{feature}</p>}
      </td>
      <td className="truncate border-b border-slate-100 px-2 py-2 text-slate-600">{teams.get(item.team_id)?.name ?? "—"}</td>
      <td className="truncate border-b border-slate-100 px-2 py-2 text-slate-600">
        {sprint ? sprint.name : <span className="italic text-slate-400">No sprint</span>}
      </td>
      <td className="border-b border-slate-100 px-2 py-2">
        <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${STATUS_STYLES[item.status]}`}>{item.status}</span>
      </td>
      <td className="border-b border-slate-100 px-2 py-2">
        <PointsPill points={item.story_points} />
      </td>
      <td className="truncate border-b border-slate-100 px-2 py-2 text-slate-600">
        {item.assignee ?? <span className="italic text-slate-400">Unassigned</span>}
      </td>
    </tr>
  );
}
