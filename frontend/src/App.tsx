import { useEffect, useMemo, useState, type ReactNode } from "react";

import { errorMessage, useFeatures, useOrganizations, useSprints, useTeamLoads, useTeams } from "./api/hooks";
import type { Organization, Sprint, TeamSprintLoad } from "./api/types";
import { Board } from "./components/Board";
import { IssueDrawer, type DrawerTarget } from "./components/IssueDrawer";
import { TopNav } from "./components/TopNav";
import { useSelection } from "./lib/selection";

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
  const { epics, features } = useFeatures(orgId);
  const teams = useMemo(() => teamsQuery.data ?? [], [teamsQuery.data]);
  const sprints = useMemo(() => sprintsQuery.data ?? [], [sprintsQuery.data]);
  const [creating, setCreating] = useState(false);

  // Fall back to sensible defaults when the URL names nothing (or something stale).
  const teamId = teams.some((t) => t.id === selection.team) ? selection.team : (teams[0]?.id ?? null);
  const sprintId = sprints.some((s) => s.id === selection.sprint) ? selection.sprint : defaultSprintId(sprints);

  useEffect(() => {
    if (teamsQuery.isSuccess && sprintsQuery.isSuccess && (teamId !== selection.team || sprintId !== selection.sprint)) {
      select({ team: teamId, sprint: sprintId });
    }
  }, [teamId, sprintId, selection.team, selection.sprint, teamsQuery.isSuccess, sprintsQuery.isSuccess, select]);

  const loadQueries = useTeamLoads(teams, sprintId);
  const loads = useMemo(() => {
    const map = new Map<number, TeamSprintLoad>();
    for (const q of loadQueries) if (q.data) map.set(q.data.team_id, q.data);
    return map;
  }, [loadQueries]);

  const drawer: DrawerTarget | null = creating
    ? teamId !== null
      ? { mode: "create", teamId, sprintId }
      : null
    : selection.item !== null
      ? { mode: "edit", id: selection.item }
      : null;

  const closeDrawer = () => {
    setCreating(false);
    select({ item: null });
  };

  let main;
  if (teamsQuery.isPending || sprintsQuery.isPending) {
    main = <p className="p-8 text-sm text-slate-500">Loading…</p>;
  } else if (teamsQuery.isError || sprintsQuery.isError) {
    main = (
      <p role="alert" className="p-8 text-sm text-red-700">
        {errorMessage(teamsQuery.error ?? sprintsQuery.error)}
      </p>
    );
  } else if (teamId === null) {
    main = <p className="p-8 text-sm text-slate-500">This organization has no teams yet.</p>;
  } else if (sprintId === null) {
    main = <p className="p-8 text-sm text-slate-500">This organization has no sprints yet.</p>;
  } else {
    main = <Board teamId={teamId} sprintId={sprintId} features={features} onOpen={(id) => select({ item: id })} />;
  }

  return (
    <div className="flex h-screen flex-col">
      <TopNav
        organizations={organizations}
        orgId={orgId}
        onSelectOrg={(id) => {
          select({ team: null, sprint: null, item: null });
          onSelectOrg(id);
        }}
        teams={teams}
        loads={loads}
        teamId={teamId}
        onSelectTeam={(id) => select({ team: id })}
        sprints={sprints}
        sprintId={sprintId}
        onSelectSprint={(id) => select({ sprint: id })}
        onNewItem={() => {
          select({ item: null });
          setCreating(true);
        }}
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
            select({ item: id });
          }}
        />
      )}
    </div>
  );
}

function FullPage({ children }: { children: ReactNode }) {
  return <div className="flex h-screen items-center justify-center p-8 text-sm text-slate-600">{children}</div>;
}
