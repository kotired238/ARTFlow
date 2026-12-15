import type { SprintStatus, WorkItemType } from "../api/types";

const TYPE_STYLES: Record<WorkItemType, string> = {
  Story: "bg-sky-100 text-sky-800 ring-sky-200",
  Enabler: "bg-violet-100 text-violet-800 ring-violet-200",
  Bug: "bg-red-100 text-red-800 ring-red-200",
};

export function TypeBadge({ type }: { type: WorkItemType }) {
  return (
    <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${TYPE_STYLES[type]}`}>
      {type}
    </span>
  );
}

export function PointsPill({ points }: { points: number | null }) {
  if (points === null) {
    return (
      <span className="whitespace-nowrap rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[11px] text-slate-400" title="Not estimated">
        – pts
      </span>
    );
  }
  return (
    <span className="whitespace-nowrap rounded-full bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-white" title={`${points} story points`}>
      {points} pts
    </span>
  );
}

const SPRINT_STYLES: Record<SprintStatus, string> = {
  Active: "bg-emerald-100 text-emerald-800",
  Planned: "bg-amber-100 text-amber-800",
  Completed: "bg-slate-200 text-slate-700",
};

export function SprintStatusBadge({ status }: { status: SprintStatus }) {
  return <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${SPRINT_STYLES[status]}`}>{status}</span>;
}

export function Avatar({ name }: { name: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-semibold text-white"
    >
      {initials}
    </span>
  );
}
