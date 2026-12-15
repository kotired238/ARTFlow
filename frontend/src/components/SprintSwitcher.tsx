import { SPRINT_STATUSES, type Sprint } from "../api/types";
import { SprintStatusBadge } from "./Badges";

interface Props {
  sprints: Sprint[];
  selectedId: number | null;
  onSelect: (sprintId: number) => void;
}

export function formatRange(sprint: Sprint): string {
  const fmt = (iso: string) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return `${fmt(sprint.start_date)} – ${fmt(sprint.end_date)}`;
}

export function SprintSwitcher({ sprints, selectedId, onSelect }: Props) {
  const selected = sprints.find((s) => s.id === selectedId);
  return (
    <div className="flex items-center gap-2">
      <label className="flex flex-col rounded-lg border border-slate-300 bg-white px-3 py-1.5 hover:border-slate-400">
        <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Sprint</span>
        <select
          aria-label="Select sprint"
          value={selectedId ?? ""}
          onChange={(e) => onSelect(Number(e.target.value))}
          className="-ml-1 bg-transparent text-sm font-semibold outline-none"
        >
          {selectedId === null && <option value="">Select a sprint</option>}
          {SPRINT_STATUSES.map((status) => {
            const group = sprints.filter((s) => s.status === status);
            return group.length ? (
              <optgroup key={status} label={status}>
                {group.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({formatRange(s)})
                  </option>
                ))}
              </optgroup>
            ) : null;
          })}
        </select>
      </label>
      {selected && (
        <span className="flex flex-col items-start gap-0.5">
          <SprintStatusBadge status={selected.status} />
          <span className="text-[11px] text-slate-500">{formatRange(selected)}</span>
        </span>
      )}
    </div>
  );
}
