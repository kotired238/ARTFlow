# ARTFlow — Scaled Agile & Sprint Workspace

## Stack & Structure
- Backend: Python 3.12, FastAPI, SQLModel/SQLite (`backend/`)
- Frontend: React 19, TypeScript strict, Vite, Tailwind CSS (`frontend/`)

## Commands
- Backend tests: `cd backend && pytest -q`
- Frontend build & tests: `cd frontend && npm run build && npm test -- --run`
- Seed demo data: `cd backend && python -m app.seed`

## Rules
- No stubbed UI actions or mock-only API endpoints; persist all changes to SQLite.
- Every slice must include happy-path and edge-case tests.
- Commit clean checkpoints on `master` only after verification.
