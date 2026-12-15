from fastapi import APIRouter, status
from sqlmodel import Session, select

from app.deps import PathId, QueryId, SessionDep
from app.models import Epic, Feature, Organization
from app.schemas import EpicCreate, EpicRead, EpicUpdate
from app.services import (
    apply_changes,
    delete,
    ensure_fk,
    ensure_no_children,
    epic_feature_counts,
    epic_progress,
    get_or_404,
    save,
)

router = APIRouter(prefix="/epics", tags=["epics"])


def to_read(session: Session, epics: list[Epic]) -> list[EpicRead]:
    ids = [e.id for e in epics]
    progress = epic_progress(session, ids)
    counts = epic_feature_counts(session, ids)
    return [
        EpicRead.model_validate(e).model_copy(
            update={"progress": progress[e.id], "feature_count": counts[e.id]}
        )
        for e in epics
    ]


@router.post("", response_model=EpicRead, status_code=status.HTTP_201_CREATED)
def create_epic(body: EpicCreate, session: SessionDep):
    ensure_fk(session, Organization, body.organization_id, "organization_id")
    epic = save(session, Epic(**body.model_dump()))
    return to_read(session, [epic])[0]


@router.get("", response_model=list[EpicRead])
def list_epics(session: SessionDep, organization_id: QueryId = None):
    stmt = select(Epic).order_by(Epic.id)
    if organization_id is not None:
        stmt = stmt.where(Epic.organization_id == organization_id)
    return to_read(session, list(session.exec(stmt).all()))


@router.get("/{epic_id}", response_model=EpicRead)
def get_epic(epic_id: PathId, session: SessionDep):
    return to_read(session, [get_or_404(session, Epic, epic_id)])[0]


@router.patch("/{epic_id}", response_model=EpicRead)
def update_epic(epic_id: PathId, body: EpicUpdate, session: SessionDep):
    epic = get_or_404(session, Epic, epic_id)
    apply_changes(epic, body.changes())
    return to_read(session, [save(session, epic)])[0]


@router.delete("/{epic_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_epic(epic_id: PathId, session: SessionDep):
    epic = get_or_404(session, Epic, epic_id)
    ensure_no_children(session, f"epic {epic_id}", [(Feature.epic_id, epic_id, "feature(s)")])
    delete(session, epic)
