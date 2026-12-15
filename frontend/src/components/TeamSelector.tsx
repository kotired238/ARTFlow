import { useEffect, useRef, useState } from "react";

import type { Team, TeamSprintLoad } from "../api/types";

interface Props {
  teams: Team[];
  loads: Map<number, TeamSprintLoad>;
  selectedId: number | null;
  onSelect: (teamId: number) => void;
}

function CapacityMeter({ team, load }: { team: Team; load: TeamSprintLoad | undefined }) {
  const committed = load?.committed_points ?? 0;
  const over = load?.over_capacity ?? false;
  const pct = team.sprint_capacity > 0 ? Math.min(100, (committed / team.sprint_capacity) * 100) : committed > 0 ? 100 : 0;
  return (
    <span className="flex flex-col items-end gap-1">
      <span className={`text-xs tabular-nums ${over ? "font-semibold text-red-600" : "text-slate-500"}`} data-testid={`load-${team.id}`}>
        {load ? `${committed} / ${team.sprint_capacity} pts` : `– / ${team.sprint_capacity} pts`}
      </span>
      <span className="h-1 w-20 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
        <span
          className={`block h-full rounded-full ${over ? "bg-red-500" : pct >= 85 ? "bg-amber-500" : "bg-emerald-500"}`}
          style={{ width: `${pct}%` }}
        />
      </span>
    </span>
  );
}

/** Team dropdown showing each team's committed sprint points vs. capacity. */
export function TeamSelector({ teams, loads, selectedId, onSelect }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = teams.find((t) => t.id === selectedId);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Select team"
        onClick={() => setOpen((o) => !o)}
        className="flex min-w-64 items-center justify-between gap-4 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-left hover:border-slate-400"
      >
        <span>
          <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-400">Team</span>
          <span className="text-sm font-semibold">{selected?.name ?? "Select a team"}</span>
        </span>
        {selected && <CapacityMeter team={selected} load={loads.get(selected.id)} />}
      </button>
      {open && (
        <ul
          role="listbox"
          aria-label="Teams"
          className="animate-fade-in absolute left-0 top-full z-30 mt-1 w-full overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
        >
          {teams.map((team) => (
            <li
              key={team.id}
              role="option"
              aria-selected={team.id === selectedId}
              tabIndex={0}
              onClick={() => {
                onSelect(team.id);
                setOpen(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect(team.id);
                  setOpen(false);
                }
              }}
              className={`flex cursor-pointer items-center justify-between gap-4 px-3 py-2 text-sm outline-none hover:bg-slate-50 focus:bg-slate-100 ${
                team.id === selectedId ? "bg-indigo-50 font-semibold" : ""
              }`}
            >
              <span>{team.name}</span>
              <CapacityMeter team={team} load={loads.get(team.id)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
