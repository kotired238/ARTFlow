"""Shared persistence helpers: lookups, FK validation, conflict checks, rollups."""

from collections.abc import Iterable
from typing import Any, TypeVar

from fastapi import HTTPException, status
from sqlalchemy import case, func
from sqlmodel import Session, SQLModel, select

from app.enums import WorkItemStatus
from app.models import Epic, Feature, WorkItem, utcnow
from app.schemas import Progress

M = TypeVar("M", bound=SQLModel)


def unprocessable(field: str, msg: str) -> HTTPException:
    """422 shaped like FastAPI's own validation errors."""
    return HTTPException(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        detail=[{"loc": ["body", field], "msg": msg, "type": "value_error"}],
    )


def conflict(msg: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=msg)


def get_or_404(session: Session, model: type[M], obj_id: int) -> M:
    obj = session.get(model, obj_id)
    if obj is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"{model.__name__} {obj_id} not found")
    return obj


def ensure_fk(session: Session, model: type[M], obj_id: int | None, field: str) -> M | None:
    """Validate a foreign key in a request body; missing target -> 422."""
    if obj_id is None:
        return None
    obj = session.get(model, obj_id)
    if obj is None:
        raise unprocessable(field, f"{model.__name__} {obj_id} does not exist")
    return obj


def ensure_no_children(session: Session, label: str, checks: Iterable[tuple[Any, int, str]]) -> None:
    """checks: (column, id, child_label). Raises 409 listing blocking children."""
    blockers = []
    for column, obj_id, child_label in checks:
        count = session.exec(select(func.count()).where(column == obj_id)).one()
        if count:
            blockers.append(f"{count} {child_label}")
    if blockers:
        raise conflict(f"Cannot delete {label}: still referenced by {', '.join(blockers)}")


def apply_changes(obj: SQLModel, changes: dict) -> None:
    for key, value in changes.items():
        setattr(obj, key, value)
    obj.updated_at = utcnow()


def save(session: Session, obj: M) -> M:
    session.add(obj)
    session.commit()
    session.refresh(obj)
    return obj


def delete(session: Session, obj: SQLModel) -> None:
    session.delete(obj)
    session.commit()


# --------------------------------------------------------------------- rollups
def _progress(total_items: int, done_items: int, total_points: int, done_points: int) -> Progress:
    if total_points > 0:
        percent = 100.0 * done_points / total_points
    elif total_items > 0:
        percent = 100.0 * done_items / total_items
    else:
        percent = 0.0
    return Progress(
        total_items=total_items,
        done_items=done_items,
        total_points=total_points,
        done_points=done_points,
        percent=round(percent, 1),
    )


def _aggregate_columns():
    is_done = WorkItem.status == WorkItemStatus.DONE
    points = func.coalesce(WorkItem.story_points, 0)
    return (
        func.count(WorkItem.id),
        func.coalesce(func.sum(case((is_done, 1), else_=0)), 0),
        func.coalesce(func.sum(points), 0),
        func.coalesce(func.sum(case((is_done, points), else_=0)), 0),
    )


def feature_progress(session: Session, feature_ids: list[int]) -> dict[int, Progress]:
    if not feature_ids:
        return {}
    stmt = (
        select(WorkItem.feature_id, *_aggregate_columns())
        .where(WorkItem.feature_id.in_(feature_ids))
        .group_by(WorkItem.feature_id)
    )
    rows = {row[0]: _progress(*row[1:]) for row in session.exec(stmt).all()}
    return {fid: rows.get(fid, Progress()) for fid in feature_ids}


def epic_progress(session: Session, epic_ids: list[int]) -> dict[int, Progress]:
    if not epic_ids:
        return {}
    stmt = (
        select(Feature.epic_id, *_aggregate_columns())
        .join(WorkItem, WorkItem.feature_id == Feature.id)
        .where(Feature.epic_id.in_(epic_ids))
        .group_by(Feature.epic_id)
    )
    rows = {row[0]: _progress(*row[1:]) for row in session.exec(stmt).all()}
    return {eid: rows.get(eid, Progress()) for eid in epic_ids}


def epic_feature_counts(session: Session, epic_ids: list[int]) -> dict[int, int]:
    if not epic_ids:
        return {}
    stmt = (
        select(Feature.epic_id, func.count(Feature.id))
        .where(Feature.epic_id.in_(epic_ids))
        .group_by(Feature.epic_id)
    )
    rows = dict(session.exec(stmt).all())
    return {eid: rows.get(eid, 0) for eid in epic_ids}


# ---------------------------------------------------------- org consistency
def org_of_feature(session: Session, feature: Feature) -> int:
    epic = session.get(Epic, feature.epic_id)
    assert epic is not None  # guaranteed by FK
    return epic.organization_id
