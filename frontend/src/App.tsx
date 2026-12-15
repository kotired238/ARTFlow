import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import {
  errorMessage,
  useBacklogItems,
  useBoardItems,
  useFeatures,
  useOrganizations,
  useSprints,
  useTeamLoads,
  useTeams,
  useUpdateWorkItem,
} from "./api/hooks";
import { WORK_ITEM_STATUSES, type Organization, type Sprint, type TeamSprintLoad, type WorkItem } from "./api/types";
import { Board } from "./components/Board";
import { CommandPalette } from "./components/CommandPalette";
import { IssueDrawer, type DrawerTarget } from "./components/IssueDrawer";
import { useToast } from "./components/Toast";
import { TopNav } from "./components/TopNav";
import { groupByStatus } from "./lib/board";
import { buildCommands } from "./lib/commands";
import { DEFAULT_BACKLOG_FILTERS, useSelection, type View } from "./lib/selection";
import { step, useShortcuts } from "./lib/useShortcuts";
import { BacklogView } from "./views/BacklogView";

/** Active sprint first, then the next planned one, then the most recent. */
export function defaultSprintId(sprints: Sprint[]): number | null {
  const pick =
    sprints.find((s) => s.status === "Active") ??
    sprints.find((s) => s.status === "Planned") ??
    sprints[sprints.length - 1];
  return pick?.id ?? null;
}

export function App() {
  const orgs = useOrganizations();
  const [orgId, setOrgId] = useState<number | null>(null);

  if (orgs.isPending) return <FullPage>Loading ARTFlow…</FullPage>;
  if (orgs.isError) {
    return (
      <FullPage>
        <div role="alert" className="text-center">
          <p className="font-medium text-red-700">{errorMessage(orgs.error)}</p>
          <button type="button" onClick={() => void orgs.refetch()} className="mt-3 rounded-lg bg-slate-900 px-3 py-1.5 text-sm text-white">
            Retry
          </button>
        </div>
      </FullPage>
    );
  }
  const organizations = orgs.data;
  const activeOrg = organizations.find((o) => o.id === orgId) ?? organizations[0];
  if (!activeOrg) {
    return (
      <FullPage>
        No organizations yet. Seed demo data with <code className="rounded bg-slate-200 px-1">python -m app.seed</code>.
      </FullPage>
    );
  }
  return <Workspace key={activeOrg.id} organizations={organizations} orgId={activeOrg.id} onSelectOrg={setOrgId} />;
}

function Workspace({
  organizations,
  orgId,
  onSelectOrg,
}: {
  organizations: Organization[];
  orgId: number;
  onSelectOrg: (id: number) => void;
}) {
  const [selection, select] = useSelection();
  const teamsQuery = useTeams(orgId);
  const sprintsQuery = useSprints(orgId);
  const hierarchy = useFeatures(orgId);
  const { epics, features } = hierarchy;
  const teams = useMemo(() => teamsQuery.data ?? [], [teamsQuery.data]);
  const sprints = useMemo(() => sprintsQuery.data ?? [], [sprintsQuery.data]);
  const [creating, setCreating] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const update = useUpdateWorkItem();
  const toast = useToast();
  const view = selection.view;

  // Fall back to sensible defaults when the URL names nothing (or something stale).
  const teamId = teams.some((t) => t.id === selection.team) ? selection.team : (teams[0]?.id ?? null);
  const sprintId = sprints.some((s) => s.id === selection.sprint) ? selection.sprint : defaultSprintId(sprints);

  useEffect(() => {
    if (teamsQuery.isSuccess && sprintsQuery.isSuccess && (teamId !== selection.team || sprintId !== selection.sprint)) {
      select({ team: teamId, sprint: sprintId });
    }
  }, [teamId, sprintId, selection.team, selection.sprint, teamsQuery.isSuccess, sprintsQuery.isSuccess, select]);

  // Same for backlog filters: a team/sprint id that no longer exists would silently
  // return an empty list and leave the dropdown showing the wrong option.
  useEffect(() => {
    if (!teamsQuery.isSuccess || !sprintsQuery.isSuccess) return;
    const { team: bteam, sprint: bsprint } = selection.backlog;
    const staleTeam = bteam !== null && !teams.some((t) => t.id === bteam);
    const staleSprint = typeof bsprint === "number" && !sprints.some((s) => s.id === bsprint);
    if (staleTeam || staleSprint) {
      select({ backlog: { ...(staleTeam && { team: null }), ...(staleSprint && { sprint: DEFAULT_BACKLOG_FILTERS.sprint }) } });
    }
  }, [selection.backlog, teams, sprints, teamsQuery.isSuccess, sprintsQuery.isSuccess, select]);

  const loadQueries = useTeamLoads(teams, sprintId);
  const loads = useMemo(() => {
    const map = new Map<number, TeamSprintLoad>();
    for (const q of loadQueries) if (q.data) map.set(q.data.team_id, q.data);
    return map;
  }, [loadQueries]);

  // Items in the current view, in on-screen order: this is what J/K walks.
  const boardItems = useBoardItems(view === "board" ? teamId : null, view === "board" ? sprintId : null);
  const backlogItems = useBacklogItems(orgId, selection.backlog, view === "backlog");
  const visibleItems = useMemo<WorkItem[]>(() => {
    if (view === "backlog") return backlogItems.data ?? [];
    const list = boardItems.data ?? [];
    const byId = new Map(list.map((i) => [i.id, i]));
    const columns = groupByStatus(list);
    return WORK_ITEM_STATUSES.flatMap((status) => columns[status].map((id) => byId.get(id)!));
  }, [view, backlogItems.data, boardItems.data]);
  const order = useMemo(() => visibleItems.map((i) => i.id), [visibleItems]);
  const selectedItem = visibleItems.find((i) => i.id === selectedId) ?? null;

  const drawer: DrawerTarget | null = creating
    ? teamId !== null
      ? {
          mode: "create",
          teamId: view === "backlog" ? (selection.backlog.team ?? teamId) : teamId,
          sprintId: view === "backlog" ? (typeof selection.backlog.sprint === "number" ? selection.backlog.sprint : null) : sprintId,
        }
      : null
    : selection.item !== null
      ? { mode: "edit", id: selection.item }
      : null;

  const closeDrawer = () => {
    setCreating(false);
    select({ item: null });
  };
  const openCreate = useCallback(() => {
    select({ item: null });
    setCreating(true);
  }, [select]);
  const openItem = useCallback(
    (id: number) => {
      setSelectedId(id);
      setCreating(false);
      select({ item: id });
    },
    [select],
  );
  const goTo = useCallback((next: View) => select({ view: next, item: null }), [select]);

  const moveSelected = useCallback(
    (target: number | null) => {
      if (!selectedItem) return;
      const name = target === null ? "No sprint" : (sprints.find((s) => s.id === target)?.name ?? `sprint ${target}`);
      update.mutateAsync({ id: selectedItem.id, patch: { sprint_id: target } }).then(
        () => toast.success(`Moved “${selectedItem.title}” to ${name}`),
        (error: unknown) => toast.error(`Move failed: ${errorMessage(error)}`),
      );
    },
    [selectedItem, sprints, update, toast],
  );

  const commands = useMemo(
    () =>
      buildCommands({
        view,
        teams,
        sprints,
        currentTeamId: teamId,
        selected: selectedItem,
        goTo,
        create: openCreate,
        moveSelected,
        switchTeam: (id) => select({ team: id, view: "board" }),
      }),
    [view, teams, sprints, teamId, selectedItem, goTo, openCreate, moveSelected, select],
  );

  useShortcuts({
    enabled: drawer === null && !paletteOpen,
    paletteEnabled: drawer === null,
    onNext: () => setSelectedId((id) => step(order, id, 1)),
    onPrev: () => setSelectedId((id) => step(order, id, -1)),
    onEdit: () => {
      if (selectedItem) openItem(selectedItem.id);
    },
    onCreate: () => {
      if (teamId !== null) openCreate();
    },
    onTogglePalette: () => setPaletteOpen((open) => !open),
  });

  let main;
  if (teamsQuery.isPending || sprintsQuery.isPending) {
    main = <p className="p-8 text-sm text-slate-500">Loading…</p>;
  } else if (teamsQuery.isError || sprintsQuery.isError) {
    main = (
      <p role="alert" className="p-8 text-sm text-red-700">
        {errorMessage(teamsQuery.error ?? sprintsQuery.error)}
      </p>
    );
  } else if (view === "backlog") {
    main = (
      <BacklogView
        orgId={orgId}
        teams={teams}
        sprints={sprints}
        epics={epics}
        features={features}
        filters={selection.backlog}
        onFiltersChange={(patch) => select({ backlog: patch })}
        query={backlogItems}
        hierarchy={hierarchy}
        selectedId={selectedId}
        onOpen={openItem}
      />
    );
  } else if (teamId === null) {
    main = <p className="p-8 text-sm text-slate-500">This organization has no teams yet.</p>;
  } else if (sprintId === null) {
    main = <p className="p-8 text-sm text-slate-500">This organization has no sprints yet.</p>;
  } else {
    main = <Board teamId={teamId} sprintId={sprintId} features={features} selectedId={selectedId} onOpen={openItem} />;
  }

  return (
    <div className="flex h-screen flex-col">
      <TopNav
        organizations={organizations}
        orgId={orgId}
        onSelectOrg={(id) => {
          select({ team: null, sprint: null, item: null, backlog: { ...DEFAULT_BACKLOG_FILTERS } });
          onSelectOrg(id);
        }}
        teams={teams}
        loads={loads}
        teamId={teamId}
        onSelectTeam={(id) => select({ team: id })}
        sprints={sprints}
        sprintId={sprintId}
        onSelectSprint={(id) => select({ sprint: id })}
        onNewItem={openCreate}
        view={view}
        onViewChange={goTo}
        onOpenPalette={() => setPaletteOpen(true)}
      />
      <main className="flex min-h-0 flex-1 flex-col">{main}</main>
      {drawer && (
        <IssueDrawer
          key={drawer.mode === "edit" ? `edit-${drawer.id}` : "create"}
          target={drawer}
          teams={teams}
          sprints={sprints}
          epics={epics}
          features={features}
          onClose={closeDrawer}
          onCreated={(id) => {
            setCreating(false);
            setSelectedId(id);
            select({ item: id });
          }}
        />
      )}
      {paletteOpen && <CommandPalette commands={commands} onClose={() => setPaletteOpen(false)} />}
    </div>
  );
}

function FullPage({ children }: { children: ReactNode }) {
  return <div className="flex h-screen items-center justify-center p-8 text-sm text-slate-600">{children}</div>;
}
