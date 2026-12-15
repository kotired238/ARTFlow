"""Idempotent demo data for ARTFlow.

Run with ``python -m app.seed``. Each record is looked up by its natural key
and inserted only if missing, so re-running never duplicates rows and never
overwrites edits made through the API.
"""

from datetime import date

from sqlalchemy.engine import Engine
from sqlmodel import Session, SQLModel, select

from app import db
from app.enums import SprintStatus, WorkItemStatus, WorkItemType
from app.models import Epic, Feature, Organization, Sprint, Team, WorkItem

ORG_NAME = "Northwind Digital ART"

TEAMS = [  # (name, sprint_capacity)
    ("Phoenix", 40),
    ("Atlas", 35),
    ("Nebula", 30),
    ("Orion", 38),
]

SPRINTS = [  # (name, start, end, status)
    ("Sprint 26.23", date(2026, 11, 23), date(2026, 12, 6), SprintStatus.COMPLETED),
    ("Sprint 26.24", date(2026, 12, 7), date(2026, 12, 20), SprintStatus.ACTIVE),
    ("Sprint 26.25", date(2026, 12, 21), date(2027, 1, 3), SprintStatus.PLANNED),
]

EPICS = {
    "portal": (
        "Self-Service Customer Portal",
        "Let customers manage accounts, billing and support without contacting the service desk.",
    ),
    "observability": (
        "Platform Observability",
        "Unified logging, tracing and SLO monitoring across all production services.",
    ),
}

FEATURES = {  # key: (epic key, title, description)
    "signup": ("portal", "Account Self-Registration", "Customers create and verify accounts on their own."),
    "billing": ("portal", "Billing History & Invoices", "Browse, filter and download past invoices."),
    "support": ("portal", "Support Ticket Center", "Open and track support tickets from the portal."),
    "logging": ("observability", "Centralized Structured Logging", "Ship structured logs from every service to one searchable store."),
    "tracing": ("observability", "Distributed Tracing", "End-to-end request traces across services."),
    "slo": ("observability", "SLO Dashboards & Alerting", "Service level objectives with burn-rate alerting."),
}

S, E, B = WorkItemType.STORY, WorkItemType.ENABLER, WorkItemType.BUG
BL, RD, IP, RV, DN = (
    WorkItemStatus.BACKLOG,
    WorkItemStatus.READY,
    WorkItemStatus.IN_PROGRESS,
    WorkItemStatus.REVIEW,
    WorkItemStatus.DONE,
)

# (team, sprint index or None, feature key or None, type, title, points, status, assignee)
WORK_ITEMS = [
    # Sprint 26.23: completed
    ("Phoenix", 0, "signup", S, "Registration form with inline validation", 5, DN, "Maya Chen"),
    ("Phoenix", 0, "signup", S, "Email verification landing page", 3, DN, "Leo Alvarez"),
    ("Atlas", 0, "signup", S, "Account creation API endpoint", 5, DN, "Sam Okafor"),
    ("Atlas", 0, "signup", E, "Password hashing with Argon2id", 3, DN, "Elena Petrova"),
    ("Atlas", 0, "billing", S, "Invoice list API with pagination", 5, DN, "Jonas Berg"),
    ("Nebula", 0, "logging", E, "Deploy log shipping agent to all clusters", 8, DN, "Aisha Rahman"),
    ("Nebula", 0, "logging", S, "JSON log format for core services", 5, DN, "Tom Becker"),
    ("Nebula", 0, None, B, "Log rotation fills disk on batch nodes", 2, DN, "Wei Zhang"),
    ("Orion", 0, "slo", S, "Define SLOs for checkout and login", 3, DN, "Carlos Mendes"),
    ("Orion", 0, "slo", E, "Provision Prometheus long-term storage", 8, DN, "Hannah Kim"),
    ("Phoenix", 0, None, B, "Header nav overlaps on small screens", 1, DN, "Priya Nair"),
    ("Orion", 0, "tracing", E, "Evaluate OpenTelemetry collector topology", 3, DN, "Ravi Patel"),
    # Sprint 26.24: active
    ("Phoenix", 1, "signup", S, "Social sign-in with Google and Microsoft", 8, IP, "Maya Chen"),
    ("Phoenix", 1, "billing", S, "Invoice history table with filters", 5, RV, "Leo Alvarez"),
    ("Phoenix", 1, "billing", S, "Download invoice as PDF", 3, RD, "Priya Nair"),
    ("Phoenix", 1, "support", S, "Support ticket submission form", 5, DN, "Maya Chen"),
    ("Atlas", 1, "billing", S, "PDF invoice rendering service", 8, IP, "Sam Okafor"),
    ("Atlas", 1, "support", S, "Ticket API with status workflow", 5, DN, "Elena Petrova"),
    ("Atlas", 1, "support", S, "Email notifications on ticket updates", 3, RD, "Jonas Berg"),
    ("Atlas", 1, None, B, "Duplicate accounts created on double submit", 2, RV, "Elena Petrova"),
    ("Nebula", 1, "logging", S, "Log search UI with saved queries", 5, IP, "Tom Becker"),
    ("Nebula", 1, "tracing", E, "Instrument API gateway with trace context", 5, DN, "Aisha Rahman"),
    ("Nebula", 1, "tracing", S, "Trace waterfall view for requests", 8, IP, "Wei Zhang"),
    ("Nebula", 1, "logging", S, "Redact PII fields before log ingestion", 3, RV, "Aisha Rahman"),
    ("Orion", 1, "slo", S, "Error budget burn-rate alerts", 5, IP, "Carlos Mendes"),
    ("Orion", 1, "slo", S, "SLO dashboard for checkout service", 3, DN, "Hannah Kim"),
    ("Orion", 1, "tracing", S, "Sampling policy for high-volume services", 3, RD, "Ravi Patel"),
    ("Orion", 1, None, B, "Pager alerts firing twice for same incident", 2, DN, "Carlos Mendes"),
    # Sprint 26.25: planned
    ("Phoenix", 2, "support", S, "Ticket detail view with conversation thread", 5, RD, "Priya Nair"),
    ("Phoenix", 2, "signup", S, "Profile settings and password change", 3, RD, "Leo Alvarez"),
    ("Atlas", 2, "billing", S, "Payment method management API", 8, RD, "Sam Okafor"),
    ("Atlas", 2, "support", E, "Attachment storage with virus scanning", 5, BL, "Jonas Berg"),
    ("Nebula", 2, "tracing", S, "Cross-service trace search by user ID", 5, RD, "Wei Zhang"),
    ("Nebula", 2, "logging", E, "Log retention tiers in object storage", 5, BL, "Tom Becker"),
    ("Orion", 2, "slo", S, "Weekly SLO report email for stakeholders", 3, RD, "Hannah Kim"),
    ("Orion", 2, "tracing", S, "Trace-to-log correlation links", 5, RD, "Ravi Patel"),
    ("Orion", 2, "slo", E, "Alert routing rules as code", 3, BL, "Carlos Mendes"),
    ("Phoenix", 2, "billing", S, "Billing contact preferences", 2, BL, "Maya Chen"),
    ("Atlas", 2, None, B, "Invoice totals off by one cent on tax rounding", 3, RD, "Elena Petrova"),
    # Unscheduled backlog
    ("Phoenix", None, "support", S, "Knowledge base article suggestions", 8, BL, None),
    ("Atlas", None, "signup", S, "Multi-factor authentication enrollment", 8, BL, None),
    ("Nebula", None, "tracing", E, "Migrate tracing backend to managed service", 13, BL, None),
    ("Orion", None, "slo", S, "Synthetic uptime checks for public endpoints", 5, BL, None),
    ("Nebula", None, "logging", S, "Log-based anomaly detection prototype", 13, BL, None),
    ("Phoenix", None, None, B, "Session expiry message shown in wrong locale", 1, BL, None),
]

DESCRIPTIONS = {
    S: "Acceptance: behaviour verified in staging and covered by automated tests.",
    E: "Technical enabler. Done when deployed to all environments and documented in the runbook.",
    B: "Reproduce, fix the root cause and add a regression test.",
}


def _get_or_create(session: Session, model: type[SQLModel], lookup: dict, defaults: dict | None = None):
    stmt = select(model)
    for key, value in lookup.items():
        stmt = stmt.where(getattr(model, key) == value)
    obj = session.exec(stmt).first()
    if obj is None:
        obj = model(**lookup, **(defaults or {}))
        session.add(obj)
        session.flush()  # assign id for dependents
    return obj


def seed(engine: Engine | None = None) -> dict[str, int]:
    """Insert any missing demo rows. Returns the row counts for the seeded org."""
    engine = engine or db.engine
    db.init_db(engine)
    with Session(engine) as session:
        org = _get_or_create(session, Organization, {"name": ORG_NAME})
        teams = {
            name: _get_or_create(
                session, Team, {"organization_id": org.id, "name": name}, {"sprint_capacity": cap}
            )
            for name, cap in TEAMS
        }
        sprints = [
            _get_or_create(
                session,
                Sprint,
                {"organization_id": org.id, "name": name},
                {"start_date": start, "end_date": end, "status": status},
            )
            for name, start, end, status in SPRINTS
        ]
        epics = {
            key: _get_or_create(
                session, Epic, {"organization_id": org.id, "title": title}, {"description": desc}
            )
            for key, (title, desc) in EPICS.items()
        }
        features = {
            key: _get_or_create(
                session, Feature, {"epic_id": epics[epic_key].id, "title": title}, {"description": desc}
            )
            for key, (epic_key, title, desc) in FEATURES.items()
        }

        rank_by_team: dict[str, float] = {}
        for team_name, sprint_idx, feature_key, wtype, title, points, status, assignee in WORK_ITEMS:
            rank_by_team[team_name] = rank_by_team.get(team_name, 0.0) + 1000.0
            _get_or_create(
                session,
                WorkItem,
                {"team_id": teams[team_name].id, "title": title},
                {
                    "type": wtype,
                    "description": DESCRIPTIONS[wtype],
                    "story_points": points,
                    "status": status,
                    "assignee": assignee,
                    "rank_order": rank_by_team[team_name],
                    "sprint_id": sprints[sprint_idx].id if sprint_idx is not None else None,
                    "feature_id": features[feature_key].id if feature_key else None,
                },
            )
        session.commit()

        team_ids = [t.id for t in teams.values()]
        return {
            "organizations": 1,
            "teams": len(session.exec(select(Team.id).where(Team.organization_id == org.id)).all()),
            "sprints": len(session.exec(select(Sprint.id).where(Sprint.organization_id == org.id)).all()),
            "epics": len(session.exec(select(Epic.id).where(Epic.organization_id == org.id)).all()),
            "features": len(
                session.exec(
                    select(Feature.id).join(Epic).where(Epic.organization_id == org.id)
                ).all()
            ),
            "work_items": len(
                session.exec(select(WorkItem.id).where(WorkItem.team_id.in_(team_ids))).all()
            ),
        }


def main() -> None:
    counts = seed()
    print("Seeded ARTFlow demo data:", ", ".join(f"{k}={v}" for k, v in counts.items()))


if __name__ == "__main__":
    main()
