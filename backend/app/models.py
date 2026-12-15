from datetime import UTC, date, datetime

from sqlalchemy import Enum as SAEnum
from sqlalchemy import UniqueConstraint
from sqlmodel import Field, SQLModel

from app.enums import SprintStatus, WorkItemStatus, WorkItemType


def utcnow() -> datetime:
    return datetime.now(UTC)


def _enum(enum_cls: type) -> SAEnum:
    # Store human-readable values (e.g. "In Progress") rather than member names.
    return SAEnum(
        enum_cls,
        values_callable=lambda e: [m.value for m in e],
        native_enum=False,
        validate_strings=True,
        length=20,
    )


class TimestampMixin(SQLModel):
    created_at: datetime = Field(default_factory=utcnow, nullable=False)
    updated_at: datetime = Field(default_factory=utcnow, nullable=False)


class Organization(TimestampMixin, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str = Field(max_length=120, unique=True, index=True)


class Team(TimestampMixin, table=True):
    __table_args__ = (UniqueConstraint("organization_id", "name", name="uq_team_org_name"),)

    id: int | None = Field(default=None, primary_key=True)
    organization_id: int = Field(foreign_key="organization.id", index=True)
    name: str = Field(max_length=120)
    sprint_capacity: int = Field(default=0, ge=0)


class Sprint(TimestampMixin, table=True):
    id: int | None = Field(default=None, primary_key=True)
    organization_id: int = Field(foreign_key="organization.id", index=True)
    name: str = Field(max_length=120)
    start_date: date
    end_date: date
    status: SprintStatus = Field(default=SprintStatus.PLANNED, sa_type=_enum(SprintStatus))


class Epic(TimestampMixin, table=True):
    id: int | None = Field(default=None, primary_key=True)
    organization_id: int = Field(foreign_key="organization.id", index=True)
    title: str = Field(max_length=200)
    description: str = ""


class Feature(TimestampMixin, table=True):
    id: int | None = Field(default=None, primary_key=True)
    epic_id: int = Field(foreign_key="epic.id", index=True)
    title: str = Field(max_length=200)
    description: str = ""


class WorkItem(TimestampMixin, table=True):
    __tablename__ = "work_item"

    id: int | None = Field(default=None, primary_key=True)
    type: WorkItemType = Field(sa_type=_enum(WorkItemType))
    title: str = Field(max_length=200)
    description: str = ""
    story_points: int | None = Field(default=None, ge=0, le=100)
    status: WorkItemStatus = Field(default=WorkItemStatus.BACKLOG, sa_type=_enum(WorkItemStatus))
    assignee: str | None = Field(default=None, max_length=120)
    rank_order: float = Field(index=True)
    team_id: int = Field(foreign_key="team.id", index=True)
    sprint_id: int | None = Field(default=None, foreign_key="sprint.id", index=True)
    feature_id: int | None = Field(default=None, foreign_key="feature.id", index=True)
