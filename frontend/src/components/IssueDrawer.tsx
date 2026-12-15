import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { ApiError, errorMessage, useCreateWorkItem, useDeleteWorkItem, useUpdateWorkItem, useWorkItem } from "../api/hooks";
import {
  MAX_STORY_POINTS,
  WORK_ITEM_STATUSES,
  WORK_ITEM_TYPES,
  type EditableField,
  type Epic,
  type Feature,
  type Sprint,
  type Team,
  type WorkItem,
  type WorkItemPatch,
  type WorkItemStatus,
  type WorkItemType,
} from "../api/types";
import { useToast } from "./Toast";

export type DrawerTarget =
  | { mode: "edit"; id: number }
  | { mode: "create"; teamId: number; sprintId: number | null };

interface Props {
  target: DrawerTarget;
  teams: Team[];
  sprints: Sprint[];
  epics: Epic[];
  features: Feature[];
  onClose: () => void;
  onCreated: (id: number) => void;
}

// ------------------------------------------------------------ draft handling
/** Form state: every field as the string an input holds. */
export type Draft = Record<EditableField, string>;

const FIELDS: EditableField[] = [
  "title",
  "description",
  "type",
  "story_points",
  "status",
  "assignee",
  "team_id",
  "sprint_id",
  "feature_id",
];

export function toDraft(item: WorkItem): Draft {
  return {
    title: item.title,
    description: item.description,
    type: item.type,
    story_points: item.story_points === null ? "" : String(item.story_points),
    status: item.status,
    assignee: item.assignee ?? "",
    team_id: String(item.team_id),
    sprint_id: item.sprint_id === null ? "" : String(item.sprint_id),
    feature_id: item.feature_id === null ? "" : String(item.feature_id),
  };
}

type Parsed = { ok: true; value: WorkItemPatch[EditableField] } | { ok: false; error: string };

/** Validate one draft field and convert it to its API value. */
export function parseField(field: EditableField, raw: string): Parsed {
  switch (field) {
    case "title": {
      const value = raw.trim();
      if (!value) return { ok: false, error: "Title is required" };
      if (value.length > 200) return { ok: false, error: "Title must be 200 characters or fewer" };
      return { ok: true, value };
    }
    case "description":
      return raw.length > 5000 ? { ok: false, error: "Description is too long" } : { ok: true, value: raw };
    case "assignee": {
      const value = raw.trim();
      if (value.length > 120) return { ok: false, error: "Assignee must be 120 characters or fewer" };
      return { ok: true, value: value || null };
    }
    case "story_points": {
      const value = raw.trim();
      if (!value) return { ok: true, value: null };
      const n = Number(value);
      if (!Number.isInteger(n)) return { ok: false, error: "Story points must be a whole number" };
      if (n < 0) return { ok: false, error: "Story points cannot be negative" };
      if (n > MAX_STORY_POINTS) return { ok: false, error: `Story points cannot exceed ${MAX_STORY_POINTS}` };
      return { ok: true, value: n };
    }
    case "type":
      return { ok: true, value: raw as WorkItemType };
    case "status":
      return { ok: true, value: raw as WorkItemStatus };
    case "team_id":
      return { ok: true, value: Number(raw) };
    case "sprint_id":
    case "feature_id":
      return { ok: true, value: raw ? Number(raw) : null };
  }
}

type SaveState = "saving" | "saved";

// ------------------------------------------------------------------- drawer
export function IssueDrawer(props: Props) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const { onClose } = props;

  // Esc closes from anywhere (focus may not be inside the panel yet).
  useEffect(() => {
    const onEscape = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onEscape);
    return () => document.removeEventListener("keydown", onEscape);
  }, [onClose]);

  // Tab is trapped inside the panel.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab" || !panelRef.current) return;
    const focusable = panelRef.current.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  // Captured during the first render, before the title input autofocuses.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);

  // Focus the panel on open (the title input autofocuses once loaded) and
  // restore focus to whatever opened the drawer on close.
  useEffect(() => {
    if (!panelRef.current?.contains(document.activeElement)) panelRef.current?.focus();
    return () => {
      if (opener?.isConnected) opener.focus();
    };
  }, [opener]);

  return (
    <div className="fixed inset-0 z-40" onKeyDown={onKeyDown}>
      <div className="animate-fade-in absolute inset-0 bg-slate-900/30" onClick={onClose} data-testid="drawer-backdrop" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="animate-slide-in outline-none absolute inset-y-0 right-0 flex w-full max-w-xl flex-col bg-white shadow-2xl"
      >
        {props.target.mode === "edit" ? (
          <EditBody {...props} id={props.target.id} titleId={titleId} />
        ) : (
          <CreateBody {...props} teamId={props.target.teamId} sprintId={props.target.sprintId} titleId={titleId} />
        )}
      </div>
    </div>
  );
}

function DrawerHeader({ titleId, title, onClose, children }: { titleId: string; title: string; onClose: () => void; children?: ReactNode }) {
  return (
    <header className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
      <h2 id={titleId} className="text-sm font-semibold text-slate-500">
        {title}
      </h2>
      <div className="flex items-center gap-2">
        {children}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          ✕
        </button>
      </div>
    </header>
  );
}

// -------------------------------------------------------------- edit mode
function EditBody({ id, titleId, onClose, ...lookups }: Props & { id: number; titleId: string }) {
  const query = useWorkItem(id);
  const update = useUpdateWorkItem();
  const remove = useDeleteWorkItem();
  const toast = useToast();
  const item = query.data;

  const [draft, setDraft] = useState<Draft | null>(item ? toDraft(item) : null);
  const [saveState, setSaveState] = useState<Partial<Record<EditableField, SaveState>>>({});
  const [errors, setErrors] = useState<Partial<Record<EditableField, string>>>({});
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const shownItem = useRef<WorkItem | undefined>(item);

  // When the server copy changes, refresh only fields the user isn't editing.
  useEffect(() => {
    if (!item) return;
    const previous = shownItem.current ? toDraft(shownItem.current) : null;
    const next = toDraft(item);
    setDraft((current) => {
      if (!current || !previous) return next;
      const merged = { ...current };
      for (const f of FIELDS) if (current[f] === previous[f]) merged[f] = next[f];
      return merged;
    });
    shownItem.current = item;
  }, [item]);

  if (query.isPending) return <DrawerMessage titleId={titleId} onClose={onClose} text="Loading…" />;
  if (query.isError || !item || !draft) {
    const gone = query.error instanceof ApiError && query.error.status === 404;
    return (
      <DrawerMessage
        titleId={titleId}
        onClose={onClose}
        text={gone ? "This work item no longer exists." : `Could not load work item: ${errorMessage(query.error)}`}
      />
    );
  }

  const commit = (field: EditableField, raw: string) => {
    const parsed = parseField(field, raw);
    if (!parsed.ok) {
      setErrors((e) => ({ ...e, [field]: parsed.error }));
      return;
    }
    setErrors((e) => ({ ...e, [field]: undefined }));
    const current = parseField(field, toDraft(item)[field]);
    if (current.ok && current.value === parsed.value) {
      // Normalise e.g. trailing whitespace back to the stored value.
      setDraft((d) => (d ? { ...d, [field]: toDraft(item)[field] } : d));
      return;
    }
    setSaveState((s) => ({ ...s, [field]: "saving" }));
    // mutateAsync, not mutate(vars, callbacks): per-call callbacks only fire for
    // the latest call, so rapid edits to several fields would never settle.
    update.mutateAsync({ id: item.id, patch: { [field]: parsed.value } }).then(
      () => {
        setSaveState((s) => ({ ...s, [field]: "saved" }));
        window.setTimeout(() => setSaveState((s) => (s[field] === "saved" ? { ...s, [field]: undefined } : s)), 2000);
      },
      (error: unknown) => {
        setSaveState((s) => ({ ...s, [field]: undefined }));
        const message = error instanceof ApiError ? (error.fieldErrors[field] ?? error.message) : errorMessage(error);
        setErrors((e) => ({ ...e, [field]: message }));
        const latest = shownItem.current ?? item;
        setDraft((d) => (d ? { ...d, [field]: toDraft(latest)[field] } : d));
      },
    );
  };

  const onDelete = () => {
    remove.mutate(item.id, {
      onSuccess: () => {
        toast.success(`Deleted “${item.title}”`);
        onClose();
      },
      onError: (error) => toast.error(`Delete failed: ${errorMessage(error)}`),
    });
  };

  return (
    <>
      <DrawerHeader titleId={titleId} title={`Work item #${item.id}`} onClose={onClose}>
        {!confirmingDelete && (
          <button
            type="button"
            onClick={() => setConfirmingDelete(true)}
            className="rounded px-2 py-1 text-sm font-medium text-red-600 hover:bg-red-50"
          >
            Delete
          </button>
        )}
      </DrawerHeader>
      {confirmingDelete && (
        <div role="alertdialog" aria-label="Confirm delete" className="flex items-center justify-between gap-3 border-b border-red-200 bg-red-50 px-5 py-3 text-sm text-red-800">
          <span>Delete this item? This cannot be undone.</span>
          <span className="flex gap-2">
            <button type="button" onClick={() => setConfirmingDelete(false)} className="rounded border border-slate-300 bg-white px-3 py-1 text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button
              type="button"
              onClick={onDelete}
              disabled={remove.isPending}
              className="rounded bg-red-600 px-3 py-1 font-semibold text-white hover:bg-red-500 disabled:opacity-60"
            >
              {remove.isPending ? "Deleting…" : "Confirm delete"}
            </button>
          </span>
        </div>
      )}
      <ItemForm
        draft={draft}
        setField={(field, value) => setDraft((d) => (d ? { ...d, [field]: value } : d))}
        commit={commit}
        errors={errors}
        saveState={saveState}
        {...lookups}
      />
    </>
  );
}

function DrawerMessage({ titleId, onClose, text }: { titleId: string; onClose: () => void; text: string }) {
  return (
    <>
      <DrawerHeader titleId={titleId} title="Work item" onClose={onClose} />
      <p className="p-5 text-sm text-slate-500">{text}</p>
    </>
  );
}

// ------------------------------------------------------------ create mode
function CreateBody({ teamId, sprintId, titleId, onClose, onCreated, ...lookups }: Props & { teamId: number; sprintId: number | null; titleId: string }) {
  const create = useCreateWorkItem();
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>({
    title: "",
    description: "",
    type: "Story",
    story_points: "",
    status: "Backlog",
    assignee: "",
    team_id: String(teamId),
    sprint_id: sprintId === null ? "" : String(sprintId),
    feature_id: "",
  });
  const [errors, setErrors] = useState<Partial<Record<EditableField, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const submit = () => {
    const body: Record<string, unknown> = {};
    const nextErrors: Partial<Record<EditableField, string>> = {};
    for (const field of FIELDS) {
      const parsed = parseField(field, draft[field]);
      if (parsed.ok) body[field] = parsed.value;
      else nextErrors[field] = parsed.error;
    }
    setErrors(nextErrors);
    setFormError(null);
    if (Object.keys(nextErrors).length) return;
    create.mutate(body as unknown as Parameters<typeof create.mutate>[0], {
      onSuccess: (item) => {
        toast.success(`Created “${item.title}”`);
        onCreated(item.id);
      },
      onError: (error) => {
        if (error instanceof ApiError && Object.keys(error.fieldErrors).length) {
          setErrors(error.fieldErrors as Partial<Record<EditableField, string>>);
        }
        setFormError(errorMessage(error));
      },
    });
  };

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <DrawerHeader titleId={titleId} title="New work item" onClose={onClose} />
      <ItemForm
        draft={draft}
        setField={(field, value) => setDraft((d) => ({ ...d, [field]: value }))}
        commit={() => undefined}
        errors={errors}
        saveState={{}}
        {...lookups}
      />
      <footer className="flex items-center justify-between gap-3 border-t border-slate-200 px-5 py-3">
        <span role={formError ? "alert" : undefined} className="text-sm text-red-600">
          {formError}
        </span>
        <span className="flex gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">
            Cancel
          </button>
          <button
            type="submit"
            disabled={create.isPending}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
          >
            {create.isPending ? "Creating…" : "Create"}
          </button>
        </span>
      </footer>
    </form>
  );
}

// ------------------------------------------------------------- shared form
interface FormProps {
  draft: Draft;
  setField: (field: EditableField, value: string) => void;
  /** Persist a field (edit mode). `raw` is passed explicitly for selects. */
  commit: (field: EditableField, raw: string) => void;
  errors: Partial<Record<EditableField, string>>;
  saveState: Partial<Record<EditableField, SaveState>>;
  teams: Team[];
  sprints: Sprint[];
  epics: Epic[];
  features: Feature[];
}

function ItemForm({ draft, setField, commit, errors, saveState, teams, sprints, epics, features }: FormProps) {
  const text = (field: EditableField) => ({
    value: draft[field],
    onChange: (e: { target: { value: string } }) => setField(field, e.target.value),
    onBlur: () => commit(field, draft[field]),
    "aria-invalid": errors[field] ? true : undefined,
  });
  const select = (field: EditableField) => ({
    value: draft[field],
    onChange: (e: { target: { value: string } }) => {
      setField(field, e.target.value);
      commit(field, e.target.value);
    },
  });
  const inputClass =
    "w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 aria-[invalid=true]:border-red-400";

  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
      <Field label="Title" field="title" errors={errors} saveState={saveState}>
        {(id) => (
          <input
            id={id}
            autoFocus
            {...text("title")}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) (e.target as HTMLInputElement).blur();
            }}
            className={`${inputClass} text-base font-semibold`}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Type" field="type" errors={errors} saveState={saveState}>
          {(id) => (
            <select id={id} {...select("type")} className={inputClass}>
              {WORK_ITEM_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Status" field="status" errors={errors} saveState={saveState}>
          {(id) => (
            <select id={id} {...select("status")} className={inputClass}>
              {WORK_ITEM_STATUSES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Story points" field="story_points" errors={errors} saveState={saveState}>
          {(id) => (
            <input id={id} type="number" inputMode="numeric" min={0} max={MAX_STORY_POINTS} step={1} placeholder="Not estimated" {...text("story_points")} className={inputClass} />
          )}
        </Field>
        <Field label="Assignee" field="assignee" errors={errors} saveState={saveState}>
          {(id) => <input id={id} placeholder="Unassigned" {...text("assignee")} className={inputClass} />}
        </Field>
        <Field label="Team" field="team_id" errors={errors} saveState={saveState}>
          {(id) => (
            <select id={id} {...select("team_id")} className={inputClass}>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Sprint" field="sprint_id" errors={errors} saveState={saveState}>
          {(id) => (
            <select id={id} {...select("sprint_id")} className={inputClass}>
              <option value="">No sprint (backlog)</option>
              {sprints.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {s.status}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <Field label="Feature" field="feature_id" errors={errors} saveState={saveState}>
        {(id) => (
          <select id={id} {...select("feature_id")} className={inputClass}>
            <option value="">None</option>
            {epics.map((epic) => {
              const group = features.filter((f) => f.epic_id === epic.id);
              return group.length ? (
                <optgroup key={epic.id} label={epic.title}>
                  {group.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.title}
                    </option>
                  ))}
                </optgroup>
              ) : null;
            })}
          </select>
        )}
      </Field>
      <Field label="Description" field="description" errors={errors} saveState={saveState}>
        {(id) => <textarea id={id} rows={8} placeholder="Add details, acceptance criteria…" {...text("description")} className={inputClass} />}
      </Field>
    </div>
  );
}

function Field({
  label,
  field,
  errors,
  saveState,
  children,
}: {
  label: string;
  field: EditableField;
  errors: Partial<Record<EditableField, string>>;
  saveState: Partial<Record<EditableField, SaveState>>;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  const state = saveState[field];
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <label htmlFor={id} className="text-xs font-medium text-slate-600">
          {label}
        </label>
        {state && (
          <span className={`text-[11px] ${state === "saving" ? "text-slate-400" : "text-emerald-600"}`} role="status">
            {state === "saving" ? "Saving…" : "Saved"}
          </span>
        )}
      </div>
      {children(id)}
      {errors[field] && (
        <p className="mt-1 text-xs text-red-600" role="alert">
          {errors[field]}
        </p>
      )}
    </div>
  );
}
