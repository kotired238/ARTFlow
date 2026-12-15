import type { WorkItem, WorkItemPatch } from "../api/types";
import { mockApi, type MockRequest, type MockResponse } from "./fetchMock";
import { epics, features, item, load, org, sprints, teams } from "./fixtures";

/** Backlog-ish fixture: items across teams, sprints, statuses and features. */
export function backlogItems(): WorkItem[] {
  return [
    item({ id: 1, title: "Invoice PDF export", team_id: 1, sprint_id: null, status: "Ready", story_points: 5, feature_id: 5 }),
    item({ id: 2, title: "Login rate limiting", team_id: 2, sprint_id: null, status: "Backlog", story_points: 3, type: "Enabler" }),
    item({ id: 3, title: "Fix invoice rounding", team_id: 1, sprint_id: null, status: "Backlog", story_points: 2, type: "Bug" }),
    item({ id: 4, title: "Sprint work", team_id: 1, sprint_id: 2, status: "In Progress", story_points: 8 }),
    item({ id: 5, title: "Done earlier", team_id: 2, sprint_id: 1, status: "Done", story_points: 1 }),
  ];
}

/** Minimal stand-in for the backend's GET /work-items filtering. */
export function filterItems(items: WorkItem[], query: URLSearchParams): WorkItem[] {
  const num = (k: string) => (query.has(k) ? Number(query.get(k)) : undefined);
  const q = query.get("q")?.toLowerCase();
  return items.filter(
    (i) =>
      (num("team_id") === undefined || i.team_id === num("team_id")) &&
      (num("sprint_id") === undefined || i.sprint_id === num("sprint_id")) &&
      (num("feature_id") === undefined || i.feature_id === num("feature_id")) &&
      (query.get("unscheduled") !== "true" || i.sprint_id === null) &&
      (query.get("no_feature") !== "true" || i.feature_id === null) &&
      (!query.has("status") || i.status === query.get("status")) &&
      (!q || i.title.toLowerCase().includes(q) || i.description.toLowerCase().includes(q)),
  );
}

/** Stub the whole workspace API over a mutable item list; returns the call log and the store. */
export function mockWorkspaceApi(overrides: Record<string, ((req: MockRequest) => MockResponse | Promise<MockResponse>) | object> = {}) {
  const store = { items: backlogItems() };
  const api = mockApi({
    "GET /api/organizations": [org],
    "GET /api/teams": teams,
    "GET /api/sprints": sprints,
    "GET /api/epics": epics,
    "GET /api/features": features,
    "GET /api/teams/1/sprints/2/load": load(1, 2, 8, 40),
    "GET /api/teams/2/sprints/2/load": load(2, 2, 0, 10),
    "GET /api/work-items": (req: MockRequest) => ({ body: filterItems(store.items, req.query) }),
    "POST /api/work-items/bulk-sprint": (req: MockRequest) => {
      const { ids, sprint_id } = req.body as { ids: number[]; sprint_id: number | null };
      store.items = store.items.map((i) => (ids.includes(i.id) ? { ...i, sprint_id } : i));
      return { body: ids.map((id) => store.items.find((i) => i.id === id)) };
    },
    ...Object.fromEntries(
      [1, 2, 3, 4, 5].flatMap((id) => [
        [`GET /api/work-items/${id}`, () => ({ body: store.items.find((i) => i.id === id) })],
        [
          `PATCH /api/work-items/${id}`,
          (req: MockRequest) => {
            store.items = store.items.map((i) => (i.id === id ? { ...i, ...(req.body as WorkItemPatch) } : i));
            return { body: store.items.find((i) => i.id === id) };
          },
        ],
      ]),
    ),
    ...overrides,
  });
  return { ...api, store };
}

export const workItemCalls = (calls: MockRequest[]) =>
  calls.filter((c) => c.method === "GET" && c.path === "/api/work-items").map((c) => c.query.toString());
