from fastapi import APIRouter, HTTPException, status
from sqlalchemy import case, func
from sqlmodel import Session, select

from app.deps import PathId, QueryId, SessionDep
from app.enums import WorkItemStatus
from app.models import Organization, Sprint, Team, WorkItem
from app.schemas import TeamCreate, TeamRead, TeamSprintLoad, TeamUpdate
from app.services import (
    apply_changes,
    conflict,
    delete,
    ensure_fk,
    ensure_no_children,
    get_or_404,
    save,
)

router = APIRouter(prefix="/teams", tags=["teams"])


def _ensure_unique_name(session: Session, org_id: int, name: str, exclude_id: int | None = None) -> None:
    stmt = select(Team.id).where(Team.organization_id == org_id, Team.name == name)
    if exclude_id is not None:
        stmt = stmt.where(Team.id != exclude_id)
    if session.exec(stmt).first() is not None:
        raise conflict(f"Team named '{name}' already exists in organization {org_id}")


@router.post("", response_model=TeamRead, status_code=status.HTTP_201_CREATED)
def create_team(body: TeamCreate, session: SessionDep):
    ensure_fk(session, Organization, body.organization_id, "organization_id")
    _ensure_unique_name(session, body.organization_id, body.name)
    return save(session, Team(**body.model_dump()))


@router.get("", response_model=list[TeamRead])
def list_teams(session: SessionDep, organization_id: QueryId = None):
    stmt = select(Team).order_by(Team.id)
    if organization_id is not None:
        stmt = stmt.where(Team.organization_id == organization_id)
    return session.exec(stmt).all()


@router.get("/{team_id}", response_model=TeamRead)
def get_team(team_id: PathId, session: SessionDep):
    return get_or_404(session, Team, team_id)


@router.patch("/{team_id}", response_model=TeamRead)
def update_team(team_id: PathId, body: TeamUpdate, session: SessionDep):
    team = get_or_404(session, Team, team_id)
    changes = body.changes()
    if "name" in changes:
        _ensure_unique_name(session, team.organization_id, changes["name"], exclude_id=team_id)
    apply_changes(team, changes)
    return save(session, team)


@router.delete("/{team_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_team(team_id: PathId, session: SessionDep):
    team = get_or_404(session, Team, team_id)
    ensure_no_children(session, f"team {team_id}", [(WorkItem.team_id, team_id, "work item(s)")])
    delete(session, team)


@router.get("/{team_id}/sprints/{sprint_id}/load", response_model=TeamSprintLoad)
def team_sprint_load(team_id: PathId, sprint_id: PathId, session: SessionDep):
    """Committed story points for one team in one sprint versus its capacity."""
    team = get_or_404(session, Team, team_id)
    sprint = get_or_404(session, Sprint, sprint_id)
    if sprint.organization_id != team.organization_id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            f"Sprint {sprint_id} does not belong to team {team_id}'s organization",
        )
    points = func.coalesce(WorkItem.story_points, 0)
    is_done = WorkItem.status == WorkItemStatus.DONE
    count, committed, done = session.exec(
        select(
            func.count(WorkItem.id),
            func.coalesce(func.sum(points), 0),
            func.coalesce(func.sum(case((is_done, points), else_=0)), 0),
        ).where(WorkItem.team_id == team_id, WorkItem.sprint_id == sprint_id)
    ).one()
    capacity = team.sprint_capacity
    utilization = round(100.0 * committed / capacity, 1) if capacity else (0.0 if not committed else 100.0)
    return TeamSprintLoad(
        team_id=team_id,
        sprint_id=sprint_id,
        sprint_capacity=capacity,
        committed_points=committed,
        done_points=done,
        item_count=count,
        utilization_percent=utilization,
        over_capacity=committed > capacity,
    )
