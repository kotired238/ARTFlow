import { useState } from "react";

import type { Sprint } from "../api/types";

interface Props {
  count: number;
  points: number;
  sprints: Sprint[];
  pending: boolean;
  onAssign: (sprintId: number | null) => void;
  onClear: () => void;
}

/** Default target: the next planned sprint, else the active one. */
export function defaultTarget(sprints: Sprint[]): string {
  const pick = sprints.find((s) => s.status === "Planned") ?? sprints.find((s) => s.status === "Active");
  return pick ? String(pick.id) : "";
}

export function BulkAssignBar({ count, points, sprints, pending, onAssign, onClear }: Props) {
  const [target, setTarget] = useState(() => defaultTarget(sprints));
  const disabled = count === 0 || pending;

  return (
    <div
      role="region"
      aria-label="Bulk actions"
      className={`flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2 text-sm ${
        count ? "border-indigo-200 bg-indigo-50" : "border-slate-200 bg-white text-slate-400"
      }`}
    >
      <span className={count ? "font-medium text-indigo-900" : ""} aria-live="polite">
        {count ? `${count} selected · ${points} pts` : "Select items to assign them to a sprint"}
      </span>
      <label className="ml-auto flex items-center gap-2">
        <span className="text-slate-500">Assign to</span>
        <select
          aria-label="Target sprint"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800"
        >
          <option value="">No sprint (backlog)</option>
          {sprints.map((s) => (
            <option key={s.id} value={s.id} disabled={s.status === "Completed"}>
              {s.name} · {s.status}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onAssign(target ? Number(target) : null)}
        className="rounded-md bg-indigo-600 px-3 py-1 font-semibold text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {pending ? "Assigning…" : "Assign"}
      </button>
      <button
        type="button"
        disabled={count === 0}
        onClick={onClear}
        className="rounded-md px-2 py-1 text-slate-600 hover:bg-white disabled:opacity-50"
      >
        Clear
      </button>
    </div>
  );
}
