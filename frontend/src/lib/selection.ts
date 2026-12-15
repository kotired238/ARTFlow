import { useCallback, useEffect, useState } from "react";

import { WORK_ITEM_STATUSES, type WorkItemStatus } from "../api/types";

export type View = "board" | "backlog";

/** Backlog sprint filter: unscheduled items, any sprint, or one sprint. */
export type SprintFilter = "none" | "all" | number;

export interface BacklogFilters {
  team: number | null;
  sprint: SprintFilter;
  status: WorkItemStatus | null;
  q: string;
}

export const DEFAULT_BACKLOG_FILTERS: BacklogFilters = { team: null, sprint: "none", status: null, q: "" };

export interface Selection {
  view: View;
  team: number | null;
  sprint: number | null;
  item: number | null;
  backlog: BacklogFilters;
}

function readInt(value: string | null): number | null {
  const n = Number(value);
  return value !== null && Number.isSafeInteger(n) && n > 0 ? n : null;
}

function readSprintFilter(value: string | null): SprintFilter {
  if (value === "all") return "all";
  return readInt(value) ?? "none";
}

export function readSelection(search: string = window.location.search): Selection {
  const params = new URLSearchParams(search);
  const status = params.get("bstatus");
  return {
    view: params.get("view") === "backlog" ? "backlog" : "board",
    team: readInt(params.get("team")),
    sprint: readInt(params.get("sprint")),
    item: readInt(params.get("item")),
    backlog: {
      team: readInt(params.get("bteam")),
      sprint: readSprintFilter(params.get("bsprint")),
      status: WORK_ITEM_STATUSES.find((s) => s === status) ?? null,
      q: params.get("q") ?? "",
    },
  };
}

/** Serialise to query params; defaults are omitted to keep URLs short. */
export function selectionParams(selection: Selection, base = new URLSearchParams()): URLSearchParams {
  const params = new URLSearchParams(base);
  const set = (key: string, value: string | number | null) => {
    if (value === null || value === "") params.delete(key);
    else params.set(key, String(value));
  };
  set("view", selection.view === "board" ? null : selection.view);
  set("team", selection.team);
  set("sprint", selection.sprint);
  set("item", selection.item);
  set("bteam", selection.backlog.team);
  set("bsprint", selection.backlog.sprint === "none" ? null : selection.backlog.sprint);
  set("bstatus", selection.backlog.status);
  set("q", selection.backlog.q.trim() || null);
  return params;
}

export type SelectionPatch = Partial<Omit<Selection, "backlog">> & { backlog?: Partial<BacklogFilters> };

/** View, board context, open item and backlog filters, mirrored to the query string. */
export function useSelection(): [Selection, (patch: SelectionPatch) => void] {
  const [selection, setSelection] = useState<Selection>(() => readSelection());

  useEffect(() => {
    const search = selectionParams(selection, new URLSearchParams(window.location.search)).toString();
    const url = `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`;
    window.history.replaceState(null, "", url);
  }, [selection]);

  const update = useCallback((patch: SelectionPatch) => {
    setSelection((current) => ({
      ...current,
      ...patch,
      backlog: patch.backlog ? { ...current.backlog, ...patch.backlog } : current.backlog,
    }));
  }, []);

  return [selection, update];
}
