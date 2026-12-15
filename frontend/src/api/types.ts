// Mirrors backend/app/schemas.py and backend/app/enums.py.

export const WORK_ITEM_STATUSES = ["Backlog", "Ready", "In Progress", "Review", "Done"] as const;
export type WorkItemStatus = (typeof WORK_ITEM_STATUSES)[number];

export const WORK_ITEM_TYPES = ["Story", "Enabler", "Bug"] as const;
export type WorkItemType = (typeof WORK_ITEM_TYPES)[number];

export const SPRINT_STATUSES = ["Active", "Planned", "Completed"] as const;
export type SprintStatus = (typeof SPRINT_STATUSES)[number];

export const MAX_STORY_POINTS = 100;

interface Record_ {
  id: number;
  created_at: string;
  updated_at: string;
}

export interface Organization extends Record_ {
  name: string;
}

export interface Team extends Record_ {
  organization_id: number;
  name: string;
  sprint_capacity: number;
}

export interface Sprint extends Record_ {
  organization_id: number;
  name: string;
  start_date: string;
  end_date: string;
  status: SprintStatus;
}

export interface Progress {
  total_items: number;
  done_items: number;
  total_points: number;
  done_points: number;
  percent: number;
}

export interface Epic extends Record_ {
  organization_id: number;
  title: string;
  description: string;
  feature_count: number;
  progress: Progress;
}

export interface Feature extends Record_ {
  epic_id: number;
  title: string;
  description: string;
  progress: Progress;
}

export interface WorkItem extends Record_ {
  type: WorkItemType;
  title: string;
  description: string;
  story_points: number | null;
  status: WorkItemStatus;
  assignee: string | null;
  rank_order: number;
  team_id: number;
  sprint_id: number | null;
  feature_id: number | null;
}

export interface WorkItemCreate {
  type: WorkItemType;
  title: string;
  description?: string;
  story_points?: number | null;
  status?: WorkItemStatus;
  assignee?: string | null;
  team_id: number;
  sprint_id?: number | null;
  feature_id?: number | null;
}

export type EditableField =
  | "title"
  | "description"
  | "type"
  | "story_points"
  | "status"
  | "assignee"
  | "team_id"
  | "sprint_id"
  | "feature_id";

export type WorkItemPatch = Partial<Pick<WorkItem, EditableField | "rank_order">>;

export interface WorkItemMove {
  status: WorkItemStatus;
  after_id: number | null;
}

export interface TeamSprintLoad {
  team_id: number;
  sprint_id: number;
  sprint_capacity: number;
  committed_points: number;
  done_points: number;
  item_count: number;
  utilization_percent: number;
  over_capacity: boolean;
}
