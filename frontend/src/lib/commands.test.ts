import { describe, expect, it, vi } from "vitest";

import { item, sprints, teams } from "../test/fixtures";
import { buildCommands, filterCommands, type CommandContext } from "./commands";
import { step } from "./useShortcuts";

function ctx(overrides: Partial<CommandContext> = {}): CommandContext {
  return {
    view: "board",
    teams,
    sprints,
    currentTeamId: 1,
    selected: null,
    goTo: vi.fn(),
    create: vi.fn(),
    moveSelected: vi.fn(),
    switchTeam: vi.fn(),
    ...overrides,
  };
}

describe("buildCommands", () => {
  it("offers navigation, create and other teams without a selection", () => {
    const labels = buildCommands(ctx()).map((c) => c.label);
    expect(labels).toEqual(["Go to Board", "Go to Backlog", "Create work item", "Switch team to Atlas"]);
  });

  it("adds a move command per other sprint plus No sprint for the selected item", () => {
    const c = ctx({ selected: item({ id: 9, title: "Fix login", sprint_id: 2 }) });
    const moves = buildCommands(c).filter((cmd) => cmd.group === "Move selected item");
    expect(moves.map((m) => m.label)).toEqual([
      "Move “Fix login” to Sprint 26.23",
      "Move “Fix login” to Sprint 26.25",
      "Move “Fix login” to No sprint",
    ]);
    moves[1]!.run();
    expect(c.moveSelected).toHaveBeenCalledWith(3);
    moves[2]!.run();
    expect(c.moveSelected).toHaveBeenCalledWith(null);
  });

  it("omits No sprint for an item already unscheduled", () => {
    const moves = buildCommands(ctx({ selected: item({ id: 9, sprint_id: null }) })).filter((c) => c.id.startsWith("move-"));
    expect(moves.map((m) => m.id)).toEqual(["move-1", "move-2", "move-3"]);
  });

  it("runs navigation and create handlers", () => {
    const c = ctx();
    const byId = Object.fromEntries(buildCommands(c).map((cmd) => [cmd.id, cmd]));
    byId["go-backlog"]!.run();
    byId["create"]!.run();
    byId["team-2"]!.run();
    expect(c.goTo).toHaveBeenCalledWith("backlog");
    expect(c.create).toHaveBeenCalled();
    expect(c.switchTeam).toHaveBeenCalledWith(2);
  });
});

describe("filterCommands", () => {
  const commands = buildCommands(ctx({ selected: item({ id: 9, title: "Fix login", sprint_id: 2 }) }));

  it("returns everything for a blank query", () => {
    expect(filterCommands(commands, "  ")).toHaveLength(commands.length);
  });

  it("matches every word in any order, case-insensitively", () => {
    expect(filterCommands(commands, "26.25 MOVE").map((c) => c.id)).toEqual(["move-3"]);
    expect(filterCommands(commands, "backlog").map((c) => c.id)).toEqual(["go-backlog", "move-none"]);
  });

  it("ranks label-prefix matches first", () => {
    expect(filterCommands(commands, "create")[0]!.id).toBe("create");
    expect(filterCommands(commands, "go").map((c) => c.id).slice(0, 2)).toEqual(["go-board", "go-backlog"]);
  });

  it("matches keywords", () => {
    expect(filterCommands(commands, "kanban").map((c) => c.id)).toEqual(["go-board"]);
  });

  it("returns nothing when no command matches", () => {
    expect(filterCommands(commands, "deploy to production")).toEqual([]);
  });
});

describe("step", () => {
  it("moves within the order and clamps at the ends", () => {
    expect(step([4, 7, 9], 7, 1)).toBe(9);
    expect(step([4, 7, 9], 9, 1)).toBe(9);
    expect(step([4, 7, 9], 4, -1)).toBe(4);
  });
  it("starts at the first (J) or last (K) item when nothing is selected", () => {
    expect(step([4, 7, 9], null, 1)).toBe(4);
    expect(step([4, 7, 9], null, -1)).toBe(9);
    expect(step([4, 7, 9], 123, 1)).toBe(4);
    expect(step([], null, 1)).toBeNull();
  });
});
