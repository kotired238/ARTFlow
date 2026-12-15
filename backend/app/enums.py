from enum import Enum


class SprintStatus(str, Enum):
    PLANNED = "Planned"
    ACTIVE = "Active"
    COMPLETED = "Completed"


class WorkItemType(str, Enum):
    STORY = "Story"
    ENABLER = "Enabler"
    BUG = "Bug"


class WorkItemStatus(str, Enum):
    BACKLOG = "Backlog"
    READY = "Ready"
    IN_PROGRESS = "In Progress"
    REVIEW = "Review"
    DONE = "Done"
