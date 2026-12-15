from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import func
from sqlmodel import Session, select

from app.deps import PathId, QueryId, SessionDep
from app.enums import WorkItemStatus, WorkItemType
from app.models import Feature, Sprint, Team, WorkItem
from app.schemas import (
    WorkItemBulkSprint,
    WorkItemCreate,
    WorkItemMove,
    WorkItemRead,
    WorkItemUpdate,
)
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
MIN_RANK_GAP = 1e-6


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


def _like_pattern(text: str) -> str:
    escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


@router.get("", response_model=list[WorkItemRead])
def list_work_items(
    session: SessionDep,
    organization_id: QueryId = None,
    team_id: QueryId = None,
    sprint_id: QueryId = None,
    unscheduled: bool = False,
    feature_id: QueryId = None,
    no_feature: bool = False,
    status: WorkItemStatus | None = None,
    type: WorkItemType | None = None,
    assignee: str | None = None,
    q: Annotated[str | None, Query(max_length=200)] = None,
):
    for flag, value, other in (("unscheduled", unscheduled, sprint_id), ("no_feature", no_feature, feature_id)):
        if value and other is not None:
            raise HTTPException(
                status_code=422,
                detail=[{"loc": ["query", flag], "msg": f"{flag} cannot be combined with {'sprint_id' if flag == 'unscheduled' else 'feature_id'}", "type": "value_error"}],
            )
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
    if organization_id is not None:
        stmt = stmt.join(Team, Team.id == WorkItem.team_id).where(Team.organization_id == organization_id)
    if unscheduled:
        stmt = stmt.where(WorkItem.sprint_id.is_(None))
    if no_feature:
        stmt = stmt.where(WorkItem.feature_id.is_(None))
    if q is not None and q.strip():
        pattern = _like_pattern(q.strip())
        stmt = stmt.where(
            WorkItem.title.ilike(pattern, escape="\\") | WorkItem.description.ilike(pattern, escape="\\")
        )
    return session.exec(stmt).all()


@router.post("/bulk-sprint", response_model=list[WorkItemRead])
def bulk_assign_sprint(body: WorkItemBulkSprint, session: SessionDep):
    """Set sprint_id on every listed item in one transaction: all or nothing."""
    items = {i.id: i for i in session.exec(select(WorkItem).where(WorkItem.id.in_(body.ids))).all()}
    missing = [i for i in body.ids if i not in items]
    if missing:
        raise unprocessable("ids", f"WorkItem(s) {', '.join(map(str, missing))} do not exist")
    sprint = ensure_fk(session, Sprint, body.sprint_id, "sprint_id")
    if sprint is not None:
        team_orgs = dict(
            session.exec(
                select(Team.id, Team.organization_id).where(Team.id.in_({i.team_id for i in items.values()}))
            ).all()
        )
        foreign = [i.id for i in items.values() if team_orgs[i.team_id] != sprint.organization_id]
        if foreign:
            raise unprocessable(
                "sprint_id",
                f"Sprint {sprint.id} belongs to a different organization than item(s) {', '.join(map(str, sorted(foreign)))}",
            )
    for item in items.values():
        apply_changes(item, {"sprint_id": body.sprint_id})
        session.add(item)
    session.commit()
    for item in items.values():
        session.refresh(item)
    return [items[i] for i in body.ids]


@router.get("/{item_id}", response_model=WorkItemRead)
def get_work_item(item_id: PathId, session: SessionDep):
    return get_or_404(session, WorkItem, item_id)


@router.patch("/{item_id}", response_model=WorkItemRead)
def update_work_item(item_id: PathId, body: WorkItemUpdate, session: SessionDep):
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


def _rank_between(prev: WorkItem | None, nxt: WorkItem | None) -> float | None:
    """Rank strictly between two neighbours, or None if there is no usable gap."""
    if prev is None and nxt is None:
        return RANK_STEP
    if prev is None:
        return nxt.rank_order - RANK_STEP
    if nxt is None:
        return prev.rank_order + RANK_STEP
    if nxt.rank_order - prev.rank_order < MIN_RANK_GAP:
        return None
    return (prev.rank_order + nxt.rank_order) / 2


@router.post("/{item_id}/move", response_model=WorkItemRead)
def move_work_item(item_id: PathId, body: WorkItemMove, session: SessionDep):
    """Set status and re-rank an item directly after `after_id` (or at the top).

    Columns on the board are the team's rank order filtered by status, so
    placing an item right after its visual neighbour is always correct.
    """
    item = get_or_404(session, WorkItem, item_id)
    if body.after_id == item_id:
        raise unprocessable("after_id", "An item cannot be placed after itself")

    others = list(
        session.exec(
            select(WorkItem)
            .where(WorkItem.team_id == item.team_id, WorkItem.id != item_id)
            .order_by(WorkItem.rank_order, WorkItem.id)
        ).all()
    )
    if body.after_id is None:
        index = -1
    else:
        index = next((i for i, o in enumerate(others) if o.id == body.after_id), None)
        if index is None:
            if session.get(WorkItem, body.after_id) is None:
                raise unprocessable("after_id", f"WorkItem {body.after_id} does not exist")
            raise unprocessable("after_id", f"WorkItem {body.after_id} belongs to a different team")

    def neighbours() -> tuple[WorkItem | None, WorkItem | None]:
        prev = others[index] if index >= 0 else None
        nxt = others[index + 1] if index + 1 < len(others) else None
        return prev, nxt

    rank = _rank_between(*neighbours())
    if rank is None:
        # Gap exhausted: renumber the team's other items, keeping their order.
        for position, other in enumerate(others, start=1):
            other.rank_order = position * RANK_STEP
            session.add(other)
        rank = _rank_between(*neighbours())

    apply_changes(item, {"status": body.status, "rank_order": rank})
    return save(session, item)


@router.delete("/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_work_item(item_id: PathId, session: SessionDep):
    delete(session, get_or_404(session, WorkItem, item_id))
