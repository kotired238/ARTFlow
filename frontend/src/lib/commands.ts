import type { Sprint, Team, WorkItem } from "../api/types";
import type { View } from "./selection";

export type CommandGroup = "Navigation" | "Work item" | "Move selected item" | "Switch team";

export interface Command {
  id: string;
  label: string;
  group: CommandGroup;
  keywords?: string;
  hint?: string;
  run: () => void;
}

export interface CommandContext {
  view: View;
  teams: Team[];
  sprints: Sprint[];
  currentTeamId: number | null;
  selected: WorkItem | null;
  goTo: (view: View) => void;
  create: () => void;
  moveSelected: (sprintId: number | null) => void;
  switchTeam: (teamId: number) => void;
}

export function buildCommands(ctx: CommandContext): Command[] {
  const commands: Command[] = [
    {
      id: "go-board",
      label: "Go to Board",
      group: "Navigation",
      keywords: "sprint kanban view",
      hint: ctx.view === "board" ? "Current" : undefined,
      run: () => ctx.goTo("board"),
    },
    {
      id: "go-backlog",
      label: "Go to Backlog",
      group: "Navigation",
      keywords: "hierarchy epics features view list",
      hint: ctx.view === "backlog" ? "Current" : undefined,
      run: () => ctx.goTo("backlog"),
    },
    { id: "create", label: "Create work item", group: "Work item", keywords: "new add story bug enabler", hint: "C", run: ctx.create },
  ];

  const selected = ctx.selected;
  if (selected) {
    for (const sprint of ctx.sprints) {
      if (sprint.id === selected.sprint_id) continue;
      commands.push({
        id: `move-${sprint.id}`,
        label: `Move “${selected.title}” to ${sprint.name}`,
        group: "Move selected item",
        keywords: `sprint ${sprint.status}`,
        hint: sprint.status,
        run: () => ctx.moveSelected(sprint.id),
      });
    }
    if (selected.sprint_id !== null) {
      commands.push({
        id: "move-none",
        label: `Move “${selected.title}” to No sprint`,
        group: "Move selected item",
        keywords: "backlog unschedule remove",
        run: () => ctx.moveSelected(null),
      });
    }
  }

  for (const team of ctx.teams) {
    if (team.id === ctx.currentTeamId) continue;
    commands.push({
      id: `team-${team.id}`,
      label: `Switch team to ${team.name}`,
      group: "Switch team",
      run: () => ctx.switchTeam(team.id),
    });
  }
  return commands;
}

/** Every query word must appear in the label, group or keywords; label-prefix matches first. */
export function filterCommands(commands: Command[], query: string): Command[] {
  const q = query.trim().toLowerCase();
  if (!q) return commands;
  const words = q.split(/\s+/);
  const scored = commands
    .map((command, index) => {
      const label = command.label.toLowerCase();
      const haystack = `${label} ${command.group.toLowerCase()} ${command.keywords?.toLowerCase() ?? ""}`;
      if (!words.every((w) => haystack.includes(w))) return null;
      const rank = label.startsWith(q) ? 0 : label.includes(q) ? 1 : 2;
      return { command, rank, index };
    })
    .filter((x): x is { command: Command; rank: number; index: number } => x !== null);
  scored.sort((a, b) => a.rank - b.rank || a.index - b.index);
  return scored.map((s) => s.command);
}
