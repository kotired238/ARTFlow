import type { Epic, Feature, Organization, Sprint, Team, TeamSprintLoad, WorkItem } from "../api/types";

const stamp = { created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" };

export const org: Organization = { id: 1, name: "Northwind Digital ART", ...stamp };

export const teams: Team[] = [
  { id: 1, organization_id: 1, name: "Phoenix", sprint_capacity: 40, ...stamp },
  { id: 2, organization_id: 1, name: "Atlas", sprint_capacity: 10, ...stamp },
];

export const sprints: Sprint[] = [
  { id: 1, organization_id: 1, name: "Sprint 26.23", start_date: "2026-11-23", end_date: "2026-12-06", status: "Completed", ...stamp },
  { id: 2, organization_id: 1, name: "Sprint 26.24", start_date: "2026-12-07", end_date: "2026-12-20", status: "Active", ...stamp },
  { id: 3, organization_id: 1, name: "Sprint 26.25", start_date: "2026-12-21", end_date: "2027-01-03", status: "Planned", ...stamp },
];

const progress = { total_items: 0, done_items: 0, total_points: 0, done_points: 0, percent: 0 };

export const epics: Epic[] = [
  {
    id: 1, organization_id: 1, title: "Customer Portal", description: "", feature_count: 2,
    progress: { total_items: 6, done_items: 2, total_points: 21, done_points: 8, percent: 38.1 },
    ...stamp,
  },
  { id: 2, organization_id: 1, title: "Platform Observability", description: "", feature_count: 0, progress, ...stamp },
];

export const features: Feature[] = [
  {
    id: 5, epic_id: 1, title: "Billing History", description: "",
    progress: { total_items: 4, done_items: 2, total_points: 13, done_points: 8, percent: 61.5 },
    ...stamp,
  },
  { id: 7, epic_id: 1, title: "Support Center", description: "",
    progress: { total_items: 2, done_items: 0, total_points: 8, done_points: 0, percent: 0 }, ...stamp },
  { id: 6, epic_id: 99, title: "Other org feature", description: "", progress, ...stamp },
];

export function item(overrides: Partial<WorkItem> & { id: number }): WorkItem {
  return {
    type: "Story",
    title: `Item ${overrides.id}`,
    description: "",
    story_points: 3,
    status: "Backlog",
    assignee: null,
    rank_order: overrides.id * 1000,
    team_id: 1,
    sprint_id: 2,
    feature_id: null,
    ...stamp,
    ...overrides,
  };
}

export function load(teamId: number, sprintId: number, committed: number, capacity: number): TeamSprintLoad {
  return {
    team_id: teamId,
    sprint_id: sprintId,
    sprint_capacity: capacity,
    committed_points: committed,
    done_points: 0,
    item_count: 1,
    utilization_percent: capacity ? (committed / capacity) * 100 : 0,
    over_capacity: committed > capacity,
  };
}
