from fastapi import APIRouter, status
from sqlmodel import Session, select

from app.deps import PathId, QueryId, SessionDep
from app.models import Epic, Feature, Team, WorkItem
from app.schemas import FeatureCreate, FeatureRead, FeatureUpdate
from app.services import (
    apply_changes,
    delete,
    ensure_fk,
    ensure_no_children,
    feature_progress,
    get_or_404,
    save,
    unprocessable,
)

router = APIRouter(prefix="/features", tags=["features"])


def to_read(session: Session, features: list[Feature]) -> list[FeatureRead]:
    progress = feature_progress(session, [f.id for f in features])
    return [
        FeatureRead.model_validate(f).model_copy(update={"progress": progress[f.id]})
        for f in features
    ]


@router.post("", response_model=FeatureRead, status_code=status.HTTP_201_CREATED)
def create_feature(body: FeatureCreate, session: SessionDep):
    ensure_fk(session, Epic, body.epic_id, "epic_id")
    feature = save(session, Feature(**body.model_dump()))
    return to_read(session, [feature])[0]


@router.get("", response_model=list[FeatureRead])
def list_features(session: SessionDep, epic_id: QueryId = None):
    stmt = select(Feature).order_by(Feature.id)
    if epic_id is not None:
        stmt = stmt.where(Feature.epic_id == epic_id)
    return to_read(session, list(session.exec(stmt).all()))


@router.get("/{feature_id}", response_model=FeatureRead)
def get_feature(feature_id: PathId, session: SessionDep):
    return to_read(session, [get_or_404(session, Feature, feature_id)])[0]


@router.patch("/{feature_id}", response_model=FeatureRead)
def update_feature(feature_id: PathId, body: FeatureUpdate, session: SessionDep):
    feature = get_or_404(session, Feature, feature_id)
    changes = body.changes()
    if "epic_id" in changes and changes["epic_id"] != feature.epic_id:
        new_epic = ensure_fk(session, Epic, changes["epic_id"], "epic_id")
        current_epic = session.get(Epic, feature.epic_id)
        if new_epic.organization_id != current_epic.organization_id:
            # Work items linked to this feature belong to teams of the current org.
            linked_other_org = session.exec(
                select(WorkItem.id)
                .join(Team, Team.id == WorkItem.team_id)
                .where(
                    WorkItem.feature_id == feature_id,
                    Team.organization_id != new_epic.organization_id,
                )
            ).first()
            if linked_other_org is not None:
                raise unprocessable(
                    "epic_id",
                    "Epic belongs to a different organization than this feature's work items",
                )
    apply_changes(feature, changes)
    return to_read(session, [save(session, feature)])[0]


@router.delete("/{feature_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_feature(feature_id: PathId, session: SessionDep):
    feature = get_or_404(session, Feature, feature_id)
    ensure_no_children(
        session, f"feature {feature_id}", [(WorkItem.feature_id, feature_id, "work item(s)")]
    )
    delete(session, feature)
