# ARTFlow

A workspace for running several agile teams on one release train (in the style of the Scaled Agile Framework, SAFe). Teams plan into shared sprints, track work on a drag-and-drop Kanban board, groom a backlog, and see Epic → Feature progress rolled up from the work underneath.

- **Backend:** Python 3.12, FastAPI, SQLModel and SQLite (`backend/`)
- **Frontend:** React 19, TypeScript (strict), Vite, Tailwind CSS v4, TanStack Query and dnd-kit (`frontend/`)

## Quick start

You need **Python 3.12+** and **Node.js 20+** (developed on Node 22). [`uv`](https://docs.astral.sh/uv/) is optional, but it can install Python 3.12 for you.

```bash
# 1. Backend: create a virtualenv and install dependencies, including test tools
cd backend
uv venv --python 3.12 .venv            # or: python3.12 -m venv .venv
uv pip install --python .venv/bin/python -e ".[dev]"   # or: .venv/bin/pip install -e ".[dev]"

# 2. Seed demo data: 1 organization, 4 teams, 3 sprints, 2 epics, 6 features, 45 work items
.venv/bin/python -m app.seed

# 3. Run the API on http://127.0.0.1:8000 (interactive docs at /docs)
.venv/bin/python -m uvicorn app.main:app --reload

# 4. In a second terminal: frontend on http://localhost:5173
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. If you `source backend/.venv/bin/activate`, you can drop the `.venv/bin/` prefixes, which is how the commands in `CLAUDE.md` are written.

### Seeding

`python -m app.seed` is **idempotent**. Each record is looked up by its natural key (org name, team name within the org, sprint name, and so on) and inserted only if missing. Running it again never creates duplicates and never overwrites changes made through the app. To start from scratch, stop the API, delete `backend/artflow.db`, and seed again.

### Configuration

| Variable | Where | Default | Purpose |
|---|---|---|---|
| `DATABASE_URL` | backend | `sqlite:///./artflow.db` | SQLAlchemy URL. The default is relative to `backend/`. |
| `CORS_ORIGINS` | backend | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated origins allowed to call the API |
| `VITE_API_URL` | frontend (build time) | `http://127.0.0.1:8000` | Base URL of the API |

## Testing

```bash
cd backend && .venv/bin/python -m pytest -q          # API tests, each on a fresh in-memory SQLite
cd frontend && npm run build && npm test -- --run    # type-check + production build, then Vitest
```

- **Backend:** every endpoint has tests for:
  - the happy path
  - validation errors (422)
  - missing IDs (404)
  - conflicts and blocked deletes (409)
  - cross-organization links
  - rank rebalancing
  - bulk all-or-nothing
  - out-of-range IDs and non-finite numbers
  - an idempotent seed
- **Frontend:** component and integration tests (Vitest, Testing Library, jsdom) against a stubbed `fetch`. They cover:
  - the board, drag logic, and optimistic moves with rollback
  - drawer editing and validation
  - backlog filtering and bulk assign
  - hierarchy rollups
  - the command palette and keyboard shortcuts
  - error states

## Using the app

| Where | What you can do |
|---|---|
| **Board** | Pick a team (each option shows committed points against `sprint_capacity`) and a sprint. Drag cards within and across the Backlog → Ready → In Progress → Review → Done columns; the order and status are saved. |
| **Backlog** | Filter by team, sprint (default: items with no sprint), status or text. Tick rows, using Shift+click for a range, and assign them to a sprint in one action. The side panel shows Epic → Feature → item rollups. |
| **Drawer** | Click a card or row to edit title, description, type, points, status, assignee, team, sprint or feature. Each field saves on blur or change. Delete asks for confirmation. |
| **Keyboard** | `Ctrl+K` / `⌘K` opens the command palette (switch view, create, move the selected item to a sprint, switch team). `J`/`K` select the next or previous item, `E` opens it, `C` creates one. Shortcuts are ignored while you're typing in a field. |

The URL holds the view, team, sprint, open item and backlog filters, so a reload or a shared link keeps your place.

## Architecture

```
artflow/
├── backend/
│   ├── app/
│   │   ├── main.py        # FastAPI app: routers under /api, CORS, error handlers, /health
│   │   ├── db.py          # engine (DATABASE_URL), SQLite foreign keys ON, session dependency
│   │   ├── models.py      # SQLModel tables
│   │   ├── schemas.py     # request/response models (inputs reject unknown fields)
│   │   ├── services.py    # lookups (404), FK checks (422), delete guards (409), rollup queries
│   │   ├── deps.py        # session and bounded ID parameter types
│   │   ├── routers/       # one module per resource
│   │   └── seed.py        # idempotent demo data
│   └── tests/
└── frontend/src/
    ├── api/               # typed fetch client (ApiError), TanStack Query hooks and cache sync
    ├── lib/               # pure logic: board ordering, DnD state, rollups, commands, URL state, shortcuts
    ├── components/        # TopNav, Board, IssueDrawer, BacklogTable, HierarchyTree, CommandPalette, …
    ├── views/             # BacklogView
    └── test/              # fetch mock, fixtures, render helpers
```

### Data model

```
Organization ─┬─< Team ─────────< WorkItem >───── Sprint (optional)
              ├─< Sprint                │
              └─< Epic ─< Feature ──────┘ (optional)
```

- **Sprints are organization-wide**, one cadence shared by all teams. A work item's sprint and feature must belong to the same organization as its team.
- **Work items:** `type` is Story | Enabler | Bug; `status` is Backlog | Ready | In Progress | Review | Done; `story_points` is 0–100 or null.
- **`rank_order`** is a float that orders items within a team. A board column is the team's rank order filtered by status.
- **Deleting a parent that still has children** returns 409 rather than cascading.

### API

Every resource has `POST`, `GET` (list, filterable), `GET /{id}`, `PATCH /{id}` (partial update) and `DELETE /{id}` under `/api`. The full schema is at http://127.0.0.1:8000/docs.

The endpoints that go beyond plain CRUD:

| Endpoint | Purpose |
|---|---|
| `GET /api/work-items?organization_id=&team_id=&sprint_id=&unscheduled=&feature_id=&no_feature=&status=&type=&assignee=&q=` | Filtered list in rank order. `q` is a case-insensitive search of title and description. |
| `POST /api/work-items/{id}/move` `{status, after_id}` | Drag and drop. The server places the item right after `after_id` (`null` means top) and re-spaces the team's ranks when the gap gets too small. |
| `POST /api/work-items/bulk-sprint` `{ids, sprint_id}` | Assign up to 500 items to a sprint (or `null` to unschedule) in one transaction. Any invalid ID or cross-org sprint rejects the whole request. |
| `GET /api/teams/{id}/sprints/{sprint_id}/load` | Committed and done points against the team's capacity |
| `GET /api/epics`, `GET /api/features` | Each includes `progress`: done/total items and points, and a completion % weighted by points (falling back to item counts when nothing is estimated). Computed with aggregate SQL, never stored. |

**Errors:**
- **422:** validation errors, `{"detail": [{"loc": ["body", "<field>"], "msg": "…", "type": "…"}]}`. This covers invalid foreign keys and IDs outside SQLite's 64-bit range.
- **404:** missing records, `{"detail": "<message>"}`.
- **409:** conflicts, `{"detail": "<message>"}`. This covers duplicate names, deletes blocked by children, and database constraint races.

### Frontend data flow

- **Server state:** TanStack Query keyed by resource. After any change, the saved item is written into every cached board list. Derived data (team loads, rollups, backlog lists, tree children) is then refetched.
- **Drag and drop:** moves update the cache optimistically and roll back with a toast if the request fails. The board refetches afterwards, because the server may have re-spaced ranks.
- **Drawer saves:** fields save one at a time. Client-side checks (blank title, points outside 0–100) stop bad values before any request. A server error appears under its field and the field reverts.
- **Failure states:** network failures surface as "Cannot reach the ARTFlow API". Load failures show a Retry button, and a top-level error boundary replaces a blank page with a reload prompt.

## Project rules

See [`CLAUDE.md`](CLAUDE.md):
- no stubbed UI actions or mock-only endpoints; everything persists to SQLite
- every slice ships with happy-path and edge-case tests
- commit on `master` only after verification
