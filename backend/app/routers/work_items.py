from fastapi import APIRouter, status
from sqlalchemy import func
from sqlmodel import Session, select

from app.deps import SessionDep
from app.enums import WorkItemStatus, WorkItemType
from app.models import Feature, Sprint, Team, WorkItem
from app.schemas import WorkItemCreate, WorkItemRead, WorkItemUpdate
from app.services import (
    apply_changes,
    delete,
    ensure_fk,
    get_or_404,
    org_of_feature,
    save,
    unprocessable,
)

router = APIRouter(prefix="/work-items", tags=["work-items"])

RANK_STEP = 1000.0


def _validate_links(
    session: Session, team_id: int, sprint_id: int | None, feature_id: int | None
) -> None:
    """All FKs must exist, and sprint/feature must belong to the team's organization."""
    team = ensure_fk(session, Team, team_id, "team_id")
    sprint = ensure_fk(session, Sprint, sprint_id, "sprint_id")
    feature = ensure_fk(session, Feature, feature_id, "feature_id")
    if sprint is not None and sprint.organization_id != team.organization_id:
        raise unprocessable("sprint_id", f"Sprint {sprint_id} belongs to a different organization than team {team_id}")
    if feature is not None and org_of_feature(session, feature) != team.organization_id:
        raise unprocessable("feature_id", f"Feature {feature_id} belongs to a different organization than team {team_id}")


def _next_rank(session: Session, team_id: int) -> float:
    current = session.exec(select(func.max(WorkItem.rank_order)).where(WorkItem.team_id == team_id)).one()
    return (current or 0.0) + RANK_STEP


@router.post("", response_model=WorkItemRead, status_code=status.HTTP_201_CREATED)
def create_work_item(body: WorkItemCreate, session: SessionDep):
    _validate_links(session, body.team_id, body.sprint_id, body.feature_id)
    data = body.model_dump()
    if data["rank_order"] is None:
        data["rank_order"] = _next_rank(session, body.team_id)
    return save(session, WorkItem(**data))


@router.get("", response_model=list[WorkItemRead])
def list_work_items(
    session: SessionDep,
    team_id: int | None = None,
    sprint_id: int | None = None,
    feature_id: int | None = None,
    status: WorkItemStatus | None = None,
    type: WorkItemType | None = None,
    assignee: str | None = None,
):
    stmt = select(WorkItem).order_by(WorkItem.rank_order, WorkItem.id)
    filters = {
        WorkItem.team_id: team_id,
        WorkItem.sprint_id: sprint_id,
        WorkItem.feature_id: feature_id,
        WorkItem.status: status,
        WorkItem.type: type,
        WorkItem.assignee: assignee,
    }
    for column, value in filters.items():
        if value is not None:
            stmt = stmt.where(column == value)
    return session.exec(stmt).all()


@router.get("/{item_id}", response_model=WorkItemRead)
def get_work_item(item_id: int, session: SessionDep):
    return get_or_404(session, WorkItem, item_id)


@router.patch("/{item_id}", response_model=WorkItemRead)
def update_work_item(item_id: int, body: WorkItemUpdate, session: SessionDep):
    item = get_or_404(session, WorkItem, item_id)
    changes = body.changes()
    if {"team_id", "sprint_id", "feature_id"} & changes.keys():
        _validate_links(
            session,
            changes.get("team_id", item.team_id),
            changes.get("sprint_id", item.sprint_id),
            changes.get("feature_id", item.feature_id),
        )
    apply_changes(item, changes)
    return save(session, item)


@router.delete("/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_work_item(item_id: int, session: SessionDep):
    delete(session, get_or_404(session, WorkItem, item_id))
