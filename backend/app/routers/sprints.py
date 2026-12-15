from fastapi import APIRouter, status
from sqlmodel import select

from app.deps import PathId, QueryId, SessionDep
from app.enums import SprintStatus
from app.models import Organization, Sprint, WorkItem
from app.schemas import SprintCreate, SprintRead, SprintUpdate
from app.services import (
    apply_changes,
    delete,
    ensure_fk,
    ensure_no_children,
    get_or_404,
    save,
    unprocessable,
)

router = APIRouter(prefix="/sprints", tags=["sprints"])


@router.post("", response_model=SprintRead, status_code=status.HTTP_201_CREATED)
def create_sprint(body: SprintCreate, session: SessionDep):
    ensure_fk(session, Organization, body.organization_id, "organization_id")
    return save(session, Sprint(**body.model_dump()))


@router.get("", response_model=list[SprintRead])
def list_sprints(
    session: SessionDep,
    organization_id: QueryId = None,
    status: SprintStatus | None = None,
):
    stmt = select(Sprint).order_by(Sprint.start_date, Sprint.id)
    if organization_id is not None:
        stmt = stmt.where(Sprint.organization_id == organization_id)
    if status is not None:
        stmt = stmt.where(Sprint.status == status)
    return session.exec(stmt).all()


@router.get("/{sprint_id}", response_model=SprintRead)
def get_sprint(sprint_id: PathId, session: SessionDep):
    return get_or_404(session, Sprint, sprint_id)


@router.patch("/{sprint_id}", response_model=SprintRead)
def update_sprint(sprint_id: PathId, body: SprintUpdate, session: SessionDep):
    sprint = get_or_404(session, Sprint, sprint_id)
    changes = body.changes()
    # Validate the merged date range, not just the fields sent in this request.
    start = changes.get("start_date", sprint.start_date)
    end = changes.get("end_date", sprint.end_date)
    if end < start:
        field = "end_date" if "end_date" in changes else "start_date"
        raise unprocessable(field, "end_date must be on or after start_date")
    apply_changes(sprint, changes)
    return save(session, sprint)


@router.delete("/{sprint_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_sprint(sprint_id: PathId, session: SessionDep):
    sprint = get_or_404(session, Sprint, sprint_id)
    ensure_no_children(session, f"sprint {sprint_id}", [(WorkItem.sprint_id, sprint_id, "work item(s)")])
    delete(session, sprint)
