import { useMemo, useRef, useState } from "react";

import { errorMessage, useBulkAssignSprint } from "../api/hooks";
import type { Epic, Feature, Sprint, Team, WorkItem } from "../api/types";
import { BacklogFilters, isFiltered } from "../components/BacklogFilters";
import { BacklogTable } from "../components/BacklogTable";
import { BulkAssignBar } from "../components/BulkAssignBar";
import { HierarchyTree } from "../components/HierarchyTree";
import { useToast } from "../components/Toast";
import { sumPoints } from "../lib/board";
import { DEFAULT_BACKLOG_FILTERS, type BacklogFilters as Filters } from "../lib/selection";

interface Props {
  orgId: number;
  teams: Team[];
  sprints: Sprint[];
  epics: Epic[];
  features: Feature[];
  filters: Filters;
  onFiltersChange: (patch: Partial<Filters>) => void;
  query: { data?: WorkItem[]; isPending: boolean; isError: boolean; isFetching: boolean; error: unknown; refetch: () => unknown };
  selectedId: number | null;
  onOpen: (id: number) => void;
  hierarchy?: { isLoading: boolean; error: unknown; refetch: () => void };
}

export function BacklogView(props: Props) {
  const { query, sprints } = props;
  const items = useMemo(() => query.data ?? [], [query.data]);
  const toast = useToast();
  const bulk = useBulkAssignSprint();
  const [checkedRaw, setChecked] = useState<Set<number>>(new Set());
  const anchor = useRef<number | null>(null);

  // Only rows still visible under the current filters count as selected.
  const checked = useMemo(() => {
    const visible = new Set(items.map((i) => i.id));
    return new Set([...checkedRaw].filter((id) => visible.has(id)));
  }, [checkedRaw, items]);
  const checkedItems = items.filter((i) => checked.has(i.id));

  const teamsById = useMemo(() => new Map(props.teams.map((t) => [t.id, t])), [props.teams]);
  const sprintsById = useMemo(() => new Map(sprints.map((s) => [s.id, s])), [sprints]);
  const featureTitles = useMemo(() => new Map(props.features.map((f) => [f.id, f.title])), [props.features]);

  const onToggle = (id: number, index: number, range: boolean) => {
    // Computed eagerly: a lazy state updater would read `anchor` after it's reassigned below.
    const from = anchor.current;
    const next = new Set(checked);
    if (range && from !== null) {
      const [lo, hi] = [Math.min(from, index), Math.max(from, index)];
      const shouldCheck = !checked.has(id);
      for (const item of items.slice(lo, hi + 1)) {
        if (shouldCheck) next.add(item.id);
        else next.delete(item.id);
      }
    } else if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setChecked(next);
    anchor.current = index;
  };

  const onToggleAll = () => {
    const all = items.length > 0 && items.every((i) => checked.has(i.id));
    setChecked(all ? new Set() : new Set(items.map((i) => i.id)));
    anchor.current = null;
  };

  const onAssign = (sprintId: number | null) => {
    const ids = checkedItems.map((i) => i.id);
    const target = sprintId === null ? "No sprint" : (sprintsById.get(sprintId)?.name ?? `sprint ${sprintId}`);
    bulk.mutate(
      { ids, sprintId },
      {
        onSuccess: (updated) => {
          toast.success(`Moved ${updated.length} item${updated.length === 1 ? "" : "s"} to ${target}`);
          setChecked(new Set());
          anchor.current = null;
        },
        onError: (error) => toast.error(`Bulk assign failed: ${errorMessage(error)}`),
      },
    );
  };

  let list;
  if (query.isPending) {
    list = <p className="p-6 text-sm text-slate-500">Loading backlog…</p>;
  } else if (query.isError) {
    list = (
      <div role="alert" className="m-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <p>Could not load work items: {errorMessage(query.error)}</p>
        <button type="button" onClick={() => void query.refetch()} className="mt-2 font-medium underline">
          Retry
        </button>
      </div>
    );
  } else if (items.length === 0) {
    list = (
      <div className="p-10 text-center text-sm text-slate-500">
        <p>No items match these filters.</p>
        {isFiltered(props.filters) && (
          <button
            type="button"
            onClick={() => props.onFiltersChange({ ...DEFAULT_BACKLOG_FILTERS })}
            className="mt-2 font-medium text-indigo-600 hover:underline"
          >
            Clear filters
          </button>
        )}
      </div>
    );
  } else {
    list = (
      <BacklogTable
        items={items}
        teams={teamsById}
        sprints={sprintsById}
        featureTitles={featureTitles}
        checked={checked}
        onToggle={onToggle}
        onToggleAll={onToggleAll}
        selectedId={props.selectedId}
        onOpen={props.onOpen}
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 gap-4 p-4">
      <section aria-label="Backlog" className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
        <BacklogFilters teams={props.teams} sprints={sprints} filters={props.filters} onChange={props.onFiltersChange} />
        <BulkAssignBar
          count={checkedItems.length}
          points={sumPoints(checkedItems)}
          sprints={sprints}
          pending={bulk.isPending}
          onAssign={onAssign}
          onClear={() => setChecked(new Set())}
        />
        <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-slate-200 bg-white">{list}</div>
        <p className="text-xs text-slate-500" data-testid="backlog-totals" aria-live="polite">
          {items.length} item{items.length === 1 ? "" : "s"} · {sumPoints(items)} pts
          {query.isFetching && !query.isPending ? " · updating…" : ""}
        </p>
      </section>
      <aside className="flex min-h-0 w-[26rem] shrink-0 flex-col rounded-xl bg-slate-200/60 p-3">
        <HierarchyTree
          orgId={props.orgId}
          epics={props.epics}
          features={props.features}
          onOpen={props.onOpen}
          isLoading={props.hierarchy?.isLoading}
          error={props.hierarchy?.error}
          onRetry={props.hierarchy?.refetch}
        />
      </aside>
    </div>
  );
}
