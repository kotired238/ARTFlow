import { useEffect, useRef, useState } from "react";

import { SPRINT_STATUSES, WORK_ITEM_STATUSES, type Sprint, type Team, type WorkItemStatus } from "../api/types";
import { DEFAULT_BACKLOG_FILTERS, type BacklogFilters as Filters, type SprintFilter } from "../lib/selection";

export const SEARCH_DEBOUNCE_MS = 250;

interface Props {
  teams: Team[];
  sprints: Sprint[];
  filters: Filters;
  onChange: (patch: Partial<Filters>) => void;
}

const selectClass =
  "rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200";

export function isFiltered(filters: Filters): boolean {
  return (
    filters.team !== DEFAULT_BACKLOG_FILTERS.team ||
    filters.sprint !== DEFAULT_BACKLOG_FILTERS.sprint ||
    filters.status !== DEFAULT_BACKLOG_FILTERS.status ||
    filters.q.trim() !== ""
  );
}

export function BacklogFilters({ teams, sprints, filters, onChange }: Props) {
  // Search is typed locally and committed after a pause, so each keystroke isn't a request.
  const [search, setSearch] = useState(filters.q);
  const committed = useRef(filters.q);

  useEffect(() => {
    if (filters.q !== committed.current) {
      committed.current = filters.q;
      setSearch(filters.q);
    }
  }, [filters.q]);

  useEffect(() => {
    if (search === committed.current) return;
    const timer = window.setTimeout(() => {
      committed.current = search;
      onChange({ q: search });
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [search, onChange]);

  return (
    <div className="flex flex-wrap items-center gap-2" role="search" aria-label="Backlog filters">
      <input
        type="search"
        aria-label="Search work items"
        placeholder="Search title or description…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        maxLength={200}
        className={`${selectClass} w-64`}
      />
      <select
        aria-label="Filter by team"
        value={filters.team ?? ""}
        onChange={(e) => onChange({ team: e.target.value ? Number(e.target.value) : null })}
        className={selectClass}
      >
        <option value="">All teams</option>
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
      <select
        aria-label="Filter by sprint"
        value={String(filters.sprint)}
        onChange={(e) => {
          const v = e.target.value;
          onChange({ sprint: (v === "none" || v === "all" ? v : Number(v)) as SprintFilter });
        }}
        className={selectClass}
      >
        <option value="none">No sprint (backlog)</option>
        <option value="all">All sprints</option>
        {SPRINT_STATUSES.map((status) => {
          const group = sprints.filter((s) => s.status === status);
          return group.length ? (
            <optgroup key={status} label={status}>
              {group.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </optgroup>
          ) : null;
        })}
      </select>
      <select
        aria-label="Filter by status"
        value={filters.status ?? ""}
        onChange={(e) => onChange({ status: (e.target.value || null) as WorkItemStatus | null })}
        className={selectClass}
      >
        <option value="">All statuses</option>
        {WORK_ITEM_STATUSES.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      {isFiltered(filters) && (
        <button
          type="button"
          onClick={() => {
            committed.current = "";
            setSearch("");
            onChange({ ...DEFAULT_BACKLOG_FILTERS });
          }}
          className="rounded-md px-2 py-1.5 text-sm text-slate-500 hover:bg-slate-200 hover:text-slate-800"
        >
          Reset filters
        </button>
      )}
    </div>
  );
}
