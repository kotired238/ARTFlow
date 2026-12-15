"""Request/response schemas. Table models are never exposed directly as input."""

from datetime import date, datetime
from typing import Annotated, ClassVar

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.enums import SprintStatus, WorkItemStatus, WorkItemType

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Description = Annotated[str, StringConstraints(max_length=5000)]
Assignee = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
StoryPoints = Annotated[int, Field(ge=0, le=100)]
Capacity = Annotated[int, Field(ge=0, le=1000)]
# SQLite INTEGER is signed 64-bit; larger values would overflow the driver (500).
MAX_ID = 2**63 - 1
Id = Annotated[int, Field(gt=0, le=MAX_ID)]


class InputModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class UpdateModel(InputModel):
    """Partial update: omitted fields are untouched. Explicit null is only
    accepted for fields listed in `nullable_fields`."""

    nullable_fields: ClassVar[frozenset[str]] = frozenset()

    @model_validator(mode="after")
    def _reject_null_for_required(self):
        bad = [
            f
            for f in self.model_fields_set
            if getattr(self, f) is None and f not in self.nullable_fields
        ]
        if bad:
            raise ValueError(f"Field(s) cannot be null: {', '.join(sorted(bad))}")
        return self

    def changes(self) -> dict:
        return self.model_dump(exclude_unset=True)


class ReadModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------- organizations
class OrganizationCreate(InputModel):
    name: Name


class OrganizationUpdate(UpdateModel):
    name: Name | None = None


class OrganizationRead(ReadModel):
    name: str


# ---------------------------------------------------------------------- teams
class TeamCreate(InputModel):
    organization_id: Id
    name: Name
    sprint_capacity: Capacity = 0


class TeamUpdate(UpdateModel):
    name: Name | None = None
    sprint_capacity: Capacity | None = None


class TeamRead(ReadModel):
    organization_id: int
    name: str
    sprint_capacity: int


class TeamSprintLoad(BaseModel):
    team_id: int
    sprint_id: int
    sprint_capacity: int
    committed_points: int
    done_points: int
    item_count: int
    utilization_percent: float
    over_capacity: bool


# -------------------------------------------------------------------- sprints
def _check_dates(start: date | None, end: date | None) -> None:
    if start is not None and end is not None and end < start:
        raise ValueError("end_date must be on or after start_date")


class SprintCreate(InputModel):
    organization_id: Id
    name: Name
    start_date: date
    end_date: date
    status: SprintStatus = SprintStatus.PLANNED

    @model_validator(mode="after")
    def _dates(self):
        _check_dates(self.start_date, self.end_date)
        return self


class SprintUpdate(UpdateModel):
    name: Name | None = None
    start_date: date | None = None
    end_date: date | None = None
    status: SprintStatus | None = None

    @model_validator(mode="after")
    def _dates(self):
        _check_dates(self.start_date, self.end_date)
        return self


class SprintRead(ReadModel):
    organization_id: int
    name: str
    start_date: date
    end_date: date
    status: SprintStatus


# ------------------------------------------------------------------- progress
class Progress(BaseModel):
    total_items: int = 0
    done_items: int = 0
    total_points: int = 0
    done_points: int = 0
    percent: float = 0.0


# ---------------------------------------------------------------------- epics
class EpicCreate(InputModel):
    organization_id: Id
    title: Title
    description: Description = ""


class EpicUpdate(UpdateModel):
    title: Title | None = None
    description: Description | None = None


class EpicRead(ReadModel):
    organization_id: int
    title: str
    description: str
    feature_count: int = 0
    progress: Progress = Progress()


# ------------------------------------------------------------------- features
class FeatureCreate(InputModel):
    epic_id: Id
    title: Title
    description: Description = ""


class FeatureUpdate(UpdateModel):
    epic_id: Id | None = None
    title: Title | None = None
    description: Description | None = None


class FeatureRead(ReadModel):
    epic_id: int
    title: str
    description: str
    progress: Progress = Progress()


# ----------------------------------------------------------------- work items
class WorkItemCreate(InputModel):
    type: WorkItemType
    title: Title
    description: Description = ""
    story_points: StoryPoints | None = None
    status: WorkItemStatus = WorkItemStatus.BACKLOG
    assignee: Assignee | None = None
    rank_order: float | None = Field(default=None, allow_inf_nan=False)
    team_id: Id
    sprint_id: Id | None = None
    feature_id: Id | None = None


class WorkItemUpdate(UpdateModel):
    nullable_fields: ClassVar[frozenset[str]] = frozenset(
        {"story_points", "assignee", "sprint_id", "feature_id"}
    )

    type: WorkItemType | None = None
    title: Title | None = None
    description: Description | None = None
    story_points: StoryPoints | None = None
    status: WorkItemStatus | None = None
    assignee: Assignee | None = None
    rank_order: float | None = Field(default=None, allow_inf_nan=False)
    team_id: Id | None = None
    sprint_id: Id | None = None
    feature_id: Id | None = None


class WorkItemMove(InputModel):
    """Drag-and-drop move: new status, placed directly after `after_id`
    in the team's rank order (null = top)."""

    status: WorkItemStatus
    after_id: Id | None = None


class WorkItemBulkSprint(InputModel):
    """Assign many items to one sprint (or unschedule with null) atomically."""

    ids: Annotated[list[Id], Field(min_length=1, max_length=500)]
    sprint_id: Id | None

    @model_validator(mode="after")
    def _unique(self):
        if len(set(self.ids)) != len(self.ids):
            raise ValueError("ids must not contain duplicates")
        return self


class WorkItemRead(ReadModel):
    type: WorkItemType
    title: str
    description: str
    story_points: int | None
    status: WorkItemStatus
    assignee: str | None
    rank_order: float
    team_id: int
    sprint_id: int | None
    feature_id: int | None
