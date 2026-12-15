import type {
  Epic,
  Feature,
  Organization,
  Sprint,
  Team,
  TeamSprintLoad,
  WorkItem,
  WorkItemCreate,
  WorkItemMove,
  WorkItemPatch,
} from "./types";

export const API_URL = (import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8000").replace(/\/+$/, "");

/** Error from the API, with per-field messages parsed from FastAPI 422 bodies. */
export class ApiError extends Error {
  readonly status: number;
  readonly fieldErrors: Record<string, string>;

  constructor(status: number, message: string, fieldErrors: Record<string, string> = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fieldErrors = fieldErrors;
  }

  static fromBody(status: number, body: unknown): ApiError {
    const detail = isObject(body) ? body.detail : undefined;
    if (typeof detail === "string") return new ApiError(status, detail);
    if (Array.isArray(detail)) {
      const fieldErrors: Record<string, string> = {};
      const messages: string[] = [];
      for (const err of detail) {
        if (!isObject(err)) continue;
        const msg = cleanMessage(typeof err.msg === "string" ? err.msg : "Invalid value");
        const loc = Array.isArray(err.loc) ? err.loc : [];
        const field = loc[0] === "body" && loc.length > 1 ? String(loc[1]) : undefined;
        if (field && !(field in fieldErrors)) fieldErrors[field] = msg;
        messages.push(field ? `${field}: ${msg}` : msg);
      }
      return new ApiError(status, messages.join("; ") || "Validation failed", fieldErrors);
    }
    return new ApiError(status, `Request failed (${status})`);
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function cleanMessage(msg: string): string {
  return msg.replace(/^Value error, /, "");
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Cannot reach the ARTFlow API. Is the backend running?");
  }
  const text = response.status === 204 ? "" : await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!response.ok) throw ApiError.fromBody(response.status, data);
  return data as T;
}

export interface WorkItemQuery {
  organization_id?: number;
  team_id?: number;
  sprint_id?: number;
  unscheduled?: boolean;
  feature_id?: number;
  no_feature?: boolean;
  status?: string;
  q?: string;
}

function query(params: Record<string, number | string | boolean | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== false && value !== "") search.set(key, String(value));
  }
  const s = search.toString();
  return s ? `?${s}` : "";
}

export const api = {
  organizations: () => request<Organization[]>("GET", "/api/organizations"),
  teams: (organizationId: number) =>
    request<Team[]>("GET", `/api/teams${query({ organization_id: organizationId })}`),
  sprints: (organizationId: number) =>
    request<Sprint[]>("GET", `/api/sprints${query({ organization_id: organizationId })}`),
  epics: (organizationId: number) =>
    request<Epic[]>("GET", `/api/epics${query({ organization_id: organizationId })}`),
  features: () => request<Feature[]>("GET", "/api/features"),
  teamLoad: (teamId: number, sprintId: number) =>
    request<TeamSprintLoad>("GET", `/api/teams/${teamId}/sprints/${sprintId}/load`),
  workItems: (filters: WorkItemQuery) =>
    request<WorkItem[]>("GET", `/api/work-items${query({ ...filters })}`),
  workItem: (id: number) => request<WorkItem>("GET", `/api/work-items/${id}`),
  createWorkItem: (body: WorkItemCreate) => request<WorkItem>("POST", "/api/work-items", body),
  updateWorkItem: (id: number, patch: WorkItemPatch) =>
    request<WorkItem>("PATCH", `/api/work-items/${id}`, patch),
  moveWorkItem: (id: number, move: WorkItemMove) =>
    request<WorkItem>("POST", `/api/work-items/${id}/move`, move),
  bulkAssignSprint: (ids: number[], sprintId: number | null) =>
    request<WorkItem[]>("POST", "/api/work-items/bulk-sprint", { ids, sprint_id: sprintId }),
  deleteWorkItem: (id: number) => request<void>("DELETE", `/api/work-items/${id}`),
};
