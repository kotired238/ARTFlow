from collections import Counter

from sqlmodel import Session, select

from app.db import make_engine
from app.enums import SprintStatus, WorkItemStatus
from app.models import Epic, Feature, Organization, Sprint, Team, WorkItem
from app.seed import seed

EXPECTED = {"organizations": 1, "teams": 4, "sprints": 3, "epics": 2, "features": 6, "work_items": 45}


def table_counts(engine) -> dict[str, int]:
    with Session(engine) as s:
        return {
            "organizations": len(s.exec(select(Organization)).all()),
            "teams": len(s.exec(select(Team)).all()),
            "sprints": len(s.exec(select(Sprint)).all()),
            "epics": len(s.exec(select(Epic)).all()),
            "features": len(s.exec(select(Feature)).all()),
            "work_items": len(s.exec(select(WorkItem)).all()),
        }


def test_seed_populates_expected_rows(tmp_path):
    engine = make_engine(f"sqlite:///{tmp_path / 'seed.db'}")
    assert seed(engine) == EXPECTED
    assert table_counts(engine) == EXPECTED


def test_seed_is_idempotent_and_keeps_user_edits(tmp_path):
    engine = make_engine(f"sqlite:///{tmp_path / 'seed.db'}")
    seed(engine)
    with Session(engine) as s:
        item = s.exec(select(WorkItem).order_by(WorkItem.id)).first()
        item.assignee = "Edited By User"
        s.add(item)
        s.commit()
        edited_id = item.id

    assert seed(engine) == EXPECTED
    assert seed(engine) == EXPECTED
    assert table_counts(engine) == EXPECTED
    with Session(engine) as s:
        assert s.get(WorkItem, edited_id).assignee == "Edited By User"


def test_seed_data_is_consistent(tmp_path):
    engine = make_engine(f"sqlite:///{tmp_path / 'seed.db'}")
    seed(engine)
    with Session(engine) as s:
        items = s.exec(select(WorkItem)).all()
        sprints = {sp.id: sp for sp in s.exec(select(Sprint)).all()}
        assert Counter(sp.status for sp in sprints.values()) == Counter(
            {SprintStatus.COMPLETED: 1, SprintStatus.ACTIVE: 1, SprintStatus.PLANNED: 1}
        )
        for it in items:
            assert it.story_points is not None and it.story_points >= 0
            if it.sprint_id and sprints[it.sprint_id].status == SprintStatus.COMPLETED:
                assert it.status == WorkItemStatus.DONE
            if it.sprint_id and sprints[it.sprint_id].status == SprintStatus.PLANNED:
                assert it.status in (WorkItemStatus.READY, WorkItemStatus.BACKLOG)
        assert any(it.sprint_id is None for it in items)
        assert {it.type.value for it in items} == {"Story", "Enabler", "Bug"}
        # Ranks are unique within each team.
        ranks = Counter((it.team_id, it.rank_order) for it in items)
        assert max(ranks.values()) == 1
