import {
  keepPreviousData,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";

import { useToast } from "../components/Toast";
import { applyLocalMove, upsertInBoard } from "../lib/board";
import type { BacklogFilters } from "../lib/selection";
import { api, ApiError, type WorkItemQuery } from "./client";
import type { Team, WorkItem, WorkItemCreate, WorkItemMove, WorkItemPatch } from "./types";

export const keys = {
  organizations: ["organizations"] as const,
  teams: (orgId: number) => ["teams", orgId] as const,
  sprints: (orgId: number) => ["sprints", orgId] as const,
  epics: (orgId: number) => ["epics", orgId] as const,
  features: ["features"] as const,
  board: (teamId: number, sprintId: number) => ["workItems", teamId, sprintId] as const,
  boards: ["workItems"] as const,
  item: (id: number) => ["workItem", id] as const,
  loads: ["teamLoad"] as const,
  load: (teamId: number, sprintId: number) => ["teamLoad", teamId, sprintId] as const,
  // Not under "workItems": those keys are board lists shaped [_, team, sprint].
  backlogs: ["backlog"] as const,
  backlog: (orgId: number, query: WorkItemQuery) => ["backlog", orgId, query] as const,
  featureItems: (featureId: number) => ["featureItems", featureId] as const,
  unlinked: (orgId: number) => ["featureItems", "none", orgId] as const,
};

/** Translate backlog filters into the work-items API query. */
export function backlogQuery(orgId: number, filters: BacklogFilters): WorkItemQuery {
  const q = filters.q.trim();
  return {
    organization_id: orgId,
    ...(filters.team !== null && { team_id: filters.team }),
    ...(filters.sprint === "none" && { unscheduled: true }),
    ...(typeof filters.sprint === "number" && { sprint_id: filters.sprint }),
    ...(filters.status !== null && { status: filters.status }),
    ...(q && { q }),
  };
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong";
}

// ------------------------------------------------------------------ queries
export const useOrganizations = () =>
  useQuery({ queryKey: keys.organizations, queryFn: api.organizations });

export const useTeams = (orgId: number | undefined) =>
  useQuery({ queryKey: keys.teams(orgId ?? 0), queryFn: () => api.teams(orgId!), enabled: !!orgId });

export const useSprints = (orgId: number | undefined) =>
  useQuery({ queryKey: keys.sprints(orgId ?? 0), queryFn: () => api.sprints(orgId!), enabled: !!orgId });

export const useEpics = (orgId: number | undefined) =>
  useQuery({ queryKey: keys.epics(orgId ?? 0), queryFn: () => api.epics(orgId!), enabled: !!orgId });

/** Features belonging to the organization's epics. */
export function useFeatures(orgId: number | undefined) {
  const epics = useEpics(orgId);
  const features = useQuery({ queryKey: keys.features, queryFn: api.features, enabled: !!orgId });
  const epicIds = new Set((epics.data ?? []).map((e) => e.id));
  return {
    epics: epics.data ?? [],
    features: (features.data ?? []).filter((f) => epicIds.has(f.epic_id)),
    isLoading: epics.isLoading || features.isLoading,
    error: epics.error ?? features.error,
    refetch: () => {
      void epics.refetch();
      void features.refetch();
    },
  };
}

export const useBoardItems = (teamId: number | null, sprintId: number | null) =>
  useQuery({
    queryKey: keys.board(teamId ?? 0, sprintId ?? 0),
    queryFn: () => api.workItems({ team_id: teamId!, sprint_id: sprintId! }),
    enabled: teamId !== null && sprintId !== null,
  });

export function useBacklogItems(orgId: number, filters: BacklogFilters, enabled = true) {
  const query = backlogQuery(orgId, filters);
  return useQuery({
    queryKey: keys.backlog(orgId, query),
    queryFn: () => api.workItems(query),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export const useFeatureItems = (featureId: number, enabled: boolean) =>
  useQuery({
    queryKey: keys.featureItems(featureId),
    queryFn: () => api.workItems({ feature_id: featureId }),
    enabled,
  });

export const useUnlinkedItems = (orgId: number) =>
  useQuery({
    queryKey: keys.unlinked(orgId),
    queryFn: () => api.workItems({ organization_id: orgId, no_feature: true }),
  });

export const useWorkItem = (id: number | null) =>
  useQuery({ queryKey: keys.item(id ?? 0), queryFn: () => api.workItem(id!), enabled: id !== null, retry: false });

export function useTeamLoads(teams: Team[], sprintId: number | null) {
  return useQueries({
    queries: teams.map((team) => ({
      queryKey: keys.load(team.id, sprintId ?? 0),
      queryFn: () => api.teamLoad(team.id, sprintId!),
      enabled: sprintId !== null,
    })),
  });
}

// ---------------------------------------------------------------- mutations
/** Refetch everything derived from work items: loads, rollups, backlog lists, tree children. */
function invalidateDerived(qc: QueryClient): void {
  void qc.invalidateQueries({ queryKey: keys.loads });
  void qc.invalidateQueries({ queryKey: keys.features });
  void qc.invalidateQueries({ queryKey: ["epics"] });
  void qc.invalidateQueries({ queryKey: keys.backlogs });
  void qc.invalidateQueries({ queryKey: ["featureItems"] });
}

/** Reflect saved items in every cached board list and in their detail caches. */
export function syncItems(qc: QueryClient, items: WorkItem[]): void {
  for (const item of items) qc.setQueryData(keys.item(item.id), item);
  for (const [key, data] of qc.getQueriesData<WorkItem[]>({ queryKey: keys.boards })) {
    const [, teamId, sprintId] = key as unknown as [string, number, number];
    if (!data) continue;
    qc.setQueryData(
      key,
      items.reduce((list, item) => upsertInBoard(list, item, teamId, sprintId), data),
    );
  }
  invalidateDerived(qc);
}

export function syncItem(qc: QueryClient, item: WorkItem): void {
  syncItems(qc, [item]);
}

function removeItem(qc: QueryClient, id: number): void {
  qc.removeQueries({ queryKey: keys.item(id) });
  for (const [key, data] of qc.getQueriesData<WorkItem[]>({ queryKey: keys.boards })) {
    if (data) qc.setQueryData(key, data.filter((i) => i.id !== id));
  }
  invalidateDerived(qc);
}

interface MoveVars extends WorkItemMove {
  id: number;
}

/** Drag-and-drop move with optimistic cache update and rollback on error. */
export function useMoveWorkItem(teamId: number, sprintId: number) {
  const qc = useQueryClient();
  const toast = useToast();
  const boardKey = keys.board(teamId, sprintId);

  return useMutation({
    mutationFn: ({ id, status, after_id }: MoveVars) => api.moveWorkItem(id, { status, after_id }),
    onMutate: async ({ id, status, after_id }) => {
      await qc.cancelQueries({ queryKey: boardKey });
      const snapshot = qc.getQueryData<WorkItem[]>(boardKey);
      if (snapshot) qc.setQueryData(boardKey, applyLocalMove(snapshot, id, status, after_id));
      return { snapshot };
    },
    onError: (error, _vars, context) => {
      if (context?.snapshot) qc.setQueryData(boardKey, context.snapshot);
      toast.error(`Move failed: ${errorMessage(error)}`);
    },
    onSuccess: (item) => syncItem(qc, item),
    // A server-side rebalance may have changed other items' ranks too.
    onSettled: () => qc.invalidateQueries({ queryKey: boardKey }),
  });
}

export function useUpdateWorkItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: WorkItemPatch }) => api.updateWorkItem(id, patch),
    onSuccess: (item) => syncItem(qc, item),
  });
}

export function useCreateWorkItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: WorkItemCreate) => api.createWorkItem(body),
    onSuccess: (item) => syncItem(qc, item),
  });
}

/** Assign many items to a sprint (null = unschedule) in one request. */
export function useBulkAssignSprint() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ ids, sprintId }: { ids: number[]; sprintId: number | null }) =>
      api.bulkAssignSprint(ids, sprintId),
    onSuccess: (items) => syncItems(qc, items),
  });
}

export function useDeleteWorkItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.deleteWorkItem(id),
    onSuccess: (_data, id) => removeItem(qc, id),
  });
}

export { ApiError };
