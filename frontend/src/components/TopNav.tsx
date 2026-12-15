import type { Organization, Sprint, Team, TeamSprintLoad } from "../api/types";
import { SprintSwitcher } from "./SprintSwitcher";
import { TeamSelector } from "./TeamSelector";

interface Props {
  organizations: Organization[];
  orgId: number;
  onSelectOrg: (orgId: number) => void;
  teams: Team[];
  loads: Map<number, TeamSprintLoad>;
  teamId: number | null;
  onSelectTeam: (teamId: number) => void;
  sprints: Sprint[];
  sprintId: number | null;
  onSelectSprint: (sprintId: number) => void;
  onNewItem: () => void;
}

export function TopNav(props: Props) {
  const org = props.organizations.find((o) => o.id === props.orgId);
  return (
    <header className="flex flex-wrap items-center gap-4 border-b border-slate-200 bg-white px-4 py-2.5">
      <div className="flex items-center gap-2 pr-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white">A</span>
        <div>
          <p className="text-sm font-bold leading-tight">ARTFlow</p>
          {props.organizations.length > 1 ? (
            <select
              aria-label="Select organization"
              value={props.orgId}
              onChange={(e) => props.onSelectOrg(Number(e.target.value))}
              className="-ml-1 bg-transparent text-xs text-slate-500 outline-none"
            >
              {props.organizations.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          ) : (
            <p className="text-xs text-slate-500">{org?.name}</p>
          )}
        </div>
      </div>
      <TeamSelector teams={props.teams} loads={props.loads} selectedId={props.teamId} onSelect={props.onSelectTeam} />
      <SprintSwitcher sprints={props.sprints} selectedId={props.sprintId} onSelect={props.onSelectSprint} />
      <button
        type="button"
        onClick={props.onNewItem}
        disabled={props.teamId === null}
        className="ml-auto rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-50"
      >
        + New Work Item
      </button>
    </header>
  );
}
