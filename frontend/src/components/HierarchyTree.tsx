import { useState, type KeyboardEvent, type ReactNode } from "react";

import { errorMessage, useFeatureItems, useUnlinkedItems } from "../api/hooks";
import type { Epic, Feature, Progress, WorkItem } from "../api/types";
import { formatRollup, sumProgress } from "../lib/rollup";
import { PointsPill, TypeBadge } from "./Badges";

interface Props {
  orgId: number;
  epics: Epic[];
  features: Feature[];
  onOpen: (id: number) => void;
  /** Load state of epics/features; without it an outage would read as "no epics". */
  isLoading?: boolean;
  error?: unknown;
  onRetry?: () => void;
}

/** Move focus between visible tree rows with ↑/↓; ←/→ collapse/expand. */
function onTreeKeyDown(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  const tree = e.currentTarget;
  const rows = Array.from(tree.querySelectorAll<HTMLElement>("[data-tree-row]"));
  const index = rows.indexOf(document.activeElement as HTMLElement);
  if (index === -1) return;
  e.preventDefault();
  rows[Math.min(rows.length - 1, Math.max(0, index + (e.key === "ArrowDown" ? 1 : -1)))]?.focus();
}

export function HierarchyTree({ orgId, epics, features, onOpen, isLoading = false, error = null, onRetry }: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const unlinked = useUnlinkedItems(orgId);
  const toggle = (key: string, open?: boolean) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (open ?? !next.has(key)) next.add(key);
      else next.delete(key);
      return next;
    });

  const total = sumProgress(epics.map((e) => e.progress));
  const totalText = formatRollup(total);

  return (
    <section aria-label="Feature hierarchy" className="flex min-h-0 flex-col">
      <header className="mb-2 flex items-baseline justify-between gap-2 px-1">
        <h2 className="text-sm font-semibold text-slate-700">Epics &amp; Features</h2>
        <span className="text-[11px] text-slate-500" title="Rollups include every team's items, regardless of list filters">
          Org-wide · {totalText.points} · {totalText.percent}
        </span>
      </header>
      {error ? (
        <div role="alert" className="mb-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          Could not load epics and features: {errorMessage(error)}
          {onRetry && (
            <button type="button" onClick={onRetry} className="ml-2 font-medium underline">
              Retry
            </button>
          )}
        </div>
      ) : null}
      <ul role="tree" aria-label="Epics and features" onKeyDown={onTreeKeyDown} className="min-h-0 flex-1 space-y-1 overflow-y-auto">
        {epics.map((epic) => {
          const children = features.filter((f) => f.epic_id === epic.id);
          const key = `epic:${epic.id}`;
          return (
            <TreeNode
              key={key}
              level={1}
              label={epic.title}
              kind="Epic"
              progress={epic.progress}
              expanded={expanded.has(key)}
              onToggle={(open) => toggle(key, open)}
              meta={`${epic.feature_count} feature${epic.feature_count === 1 ? "" : "s"}`}
            >
              {children.length === 0 ? (
                <EmptyRow text="No features yet" />
              ) : (
                children.map((feature) => {
                  const fkey = `feature:${feature.id}`;
                  return (
                    <TreeNode
                      key={fkey}
                      level={2}
                      label={feature.title}
                      kind="Feature"
                      progress={feature.progress}
                      expanded={expanded.has(fkey)}
                      onToggle={(open) => toggle(fkey, open)}
                    >
                      <FeatureChildren featureId={feature.id} onOpen={onOpen} />
                    </TreeNode>
                  );
                })
              )}
            </TreeNode>
          );
        })}
        {epics.length === 0 && !error && <EmptyRow text={isLoading ? "Loading…" : "No epics in this organization yet"} />}
        <TreeNode
          level={1}
          label="No feature"
          kind="Unlinked"
          progress={unlinked.data ? itemsProgress(unlinked.data) : undefined}
          expanded={expanded.has("none")}
          onToggle={(open) => toggle("none", open)}
        >
          <ItemRows query={unlinked} onOpen={onOpen} />
        </TreeNode>
      </ul>
    </section>
  );
}

/** Rollup for a plain list of items (used for the "No feature" group). */
export function itemsProgress(items: WorkItem[]): Progress {
  return sumProgress(
    items.map((i) => {
      const done = i.status === "Done";
      const pts = i.story_points ?? 0;
      return { total_items: 1, done_items: done ? 1 : 0, total_points: pts, done_points: done ? pts : 0, percent: 0 };
    }),
  );
}

function TreeNode({
  level,
  label,
  kind,
  progress,
  expanded,
  onToggle,
  meta,
  children,
}: {
  level: 1 | 2;
  label: string;
  kind: string;
  progress: Progress | undefined;
  expanded: boolean;
  onToggle: (open?: boolean) => void;
  meta?: string;
  children: ReactNode;
}) {
  const text = progress ? formatRollup(progress) : null;
  return (
    <li role="treeitem" aria-expanded={expanded} aria-level={level} aria-label={label} className="list-none">
      <div
        data-tree-row
        tabIndex={0}
        onClick={() => onToggle()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onToggle();
          } else if (e.key === "ArrowRight") {
            e.preventDefault();
            onToggle(true);
          } else if (e.key === "ArrowLeft") {
            e.preventDefault();
            onToggle(false);
          }
        }}
        className={`flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 outline-none hover:bg-white focus-visible:ring-2 focus-visible:ring-indigo-500 ${
          level === 1 ? "bg-white/70" : "ml-5"
        }`}
      >
        <span aria-hidden="true" className={`text-xs text-slate-400 transition-transform ${expanded ? "rotate-90" : ""}`}>
          ▶
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className={`rounded px-1 text-[10px] font-semibold uppercase ${level === 1 ? "bg-indigo-100 text-indigo-700" : "bg-teal-100 text-teal-700"}`}>
              {kind}
            </span>
            <span className={`truncate ${level === 1 ? "font-semibold" : "font-medium"} text-sm text-slate-800`}>{label}</span>
          </span>
          <span className="mt-1 flex items-center gap-2">
            <span
              className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200"
              role="progressbar"
              aria-label={`${label} completion`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress?.percent ?? 0}
            >
              <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, progress?.percent ?? 0)}%` }} />
            </span>
            <span className="w-12 text-right text-xs font-semibold tabular-nums text-slate-700" data-testid="rollup-percent">
              {text?.percent ?? "…"}
            </span>
          </span>
          <span className="mt-0.5 flex gap-3 text-[11px] text-slate-500">
            <span data-testid="rollup-points">{text?.points ?? "…"}</span>
            <span data-testid="rollup-items">{text?.items ?? ""}</span>
            {meta && <span>{meta}</span>}
          </span>
        </span>
      </div>
      {expanded && (
        <ul role="group" className={`mt-1 space-y-1 ${level === 1 ? "" : "ml-10"}`}>
          {children}
        </ul>
      )}
    </li>
  );
}

function FeatureChildren({ featureId, onOpen }: { featureId: number; onOpen: (id: number) => void }) {
  const query = useFeatureItems(featureId, true);
  return <ItemRows query={query} onOpen={onOpen} />;
}

function ItemRows({
  query,
  onOpen,
}: {
  query: { data?: WorkItem[]; isPending: boolean; isError: boolean; error: unknown };
  onOpen: (id: number) => void;
}) {
  if (query.isPending) return <EmptyRow text="Loading…" />;
  if (query.isError) return <EmptyRow text={`Could not load items: ${errorMessage(query.error)}`} />;
  if (!query.data?.length) return <EmptyRow text="No items" />;
  return (
    <>
      {query.data.map((item) => (
        <li key={item.id} role="none" className="list-none">
          <button
            type="button"
            data-tree-row
            onClick={() => onOpen(item.id)}
            className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-xs hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500"
          >
            <TypeBadge type={item.type} />
            <span className={`min-w-0 flex-1 truncate ${item.status === "Done" ? "text-slate-400 line-through" : "text-slate-700"}`}>
              {item.title}
            </span>
            <span className="shrink-0 text-[11px] text-slate-500">{item.status}</span>
            <PointsPill points={item.story_points} />
          </button>
        </li>
      ))}
    </>
  );
}

function EmptyRow({ text }: { text: string }) {
  return <li className="ml-5 list-none px-2 py-1 text-xs italic text-slate-400">{text}</li>;
}
