from fastapi import APIRouter, status
from sqlmodel import Session, select

from app.deps import PathId, SessionDep
from app.models import Epic, Organization, Sprint, Team
from app.schemas import OrganizationCreate, OrganizationRead, OrganizationUpdate
from app.services import apply_changes, conflict, delete, ensure_no_children, get_or_404, save

router = APIRouter(prefix="/organizations", tags=["organizations"])


def _ensure_unique_name(session: Session, name: str, exclude_id: int | None = None) -> None:
    stmt = select(Organization.id).where(Organization.name == name)
    if exclude_id is not None:
        stmt = stmt.where(Organization.id != exclude_id)
    if session.exec(stmt).first() is not None:
        raise conflict(f"Organization named '{name}' already exists")


@router.post("", response_model=OrganizationRead, status_code=status.HTTP_201_CREATED)
def create_organization(body: OrganizationCreate, session: SessionDep):
    _ensure_unique_name(session, body.name)
    return save(session, Organization(**body.model_dump()))


@router.get("", response_model=list[OrganizationRead])
def list_organizations(session: SessionDep):
    return session.exec(select(Organization).order_by(Organization.id)).all()


@router.get("/{org_id}", response_model=OrganizationRead)
def get_organization(org_id: PathId, session: SessionDep):
    return get_or_404(session, Organization, org_id)


@router.patch("/{org_id}", response_model=OrganizationRead)
def update_organization(org_id: PathId, body: OrganizationUpdate, session: SessionDep):
    org = get_or_404(session, Organization, org_id)
    changes = body.changes()
    if "name" in changes:
        _ensure_unique_name(session, changes["name"], exclude_id=org_id)
    apply_changes(org, changes)
    return save(session, org)


@router.delete("/{org_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_organization(org_id: PathId, session: SessionDep):
    org = get_or_404(session, Organization, org_id)
    ensure_no_children(
        session,
        f"organization {org_id}",
        [
            (Team.organization_id, org_id, "team(s)"),
            (Sprint.organization_id, org_id, "sprint(s)"),
            (Epic.organization_id, org_id, "epic(s)"),
        ],
    )
    delete(session, org)
