from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session

from app.db import get_session, init_db, make_engine
from app.main import app


@pytest.fixture
def engine():
    eng = make_engine("sqlite://", poolclass=StaticPool)
    init_db(eng)
    yield eng
    eng.dispose()


@pytest.fixture
def client(engine) -> Iterator[TestClient]:
    def _session() -> Iterator[Session]:
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_session] = _session
    # Not used as a context manager: the app lifespan would create the real DB file.
    yield TestClient(app)
    app.dependency_overrides.clear()


class Factory:
    """Thin helpers that create records through the API and assert success."""

    def __init__(self, client: TestClient):
        self.c = client
        self._n = 0

    def _post(self, path: str, body: dict) -> dict:
        r = self.c.post(path, json=body)
        assert r.status_code == 201, r.text
        return r.json()

    def _uid(self) -> int:
        self._n += 1
        return self._n

    def org(self, **kw) -> dict:
        return self._post("/api/organizations", {"name": f"Org {self._uid()}", **kw})

    def team(self, org_id: int, **kw) -> dict:
        body = {"organization_id": org_id, "name": f"Team {self._uid()}", "sprint_capacity": 30}
        return self._post("/api/teams", {**body, **kw})

    def sprint(self, org_id: int, **kw) -> dict:
        body = {
            "organization_id": org_id,
            "name": f"Sprint {self._uid()}",
            "start_date": "2026-12-07",
            "end_date": "2026-12-20",
        }
        return self._post("/api/sprints", {**body, **kw})

    def epic(self, org_id: int, **kw) -> dict:
        return self._post("/api/epics", {"organization_id": org_id, "title": f"Epic {self._uid()}", **kw})

    def feature(self, epic_id: int, **kw) -> dict:
        return self._post("/api/features", {"epic_id": epic_id, "title": f"Feature {self._uid()}", **kw})

    def item(self, team_id: int, **kw) -> dict:
        body = {"type": "Story", "title": f"Item {self._uid()}", "team_id": team_id}
        return self._post("/api/work-items", {**body, **kw})


@pytest.fixture
def make(client) -> Factory:
    return Factory(client)


def error_fields(response) -> set[str]:
    """Body field names mentioned in a 422 response's error locations."""
    return {
        str(part)
        for err in response.json()["detail"]
        if err["loc"][0] == "body"
        for part in err["loc"][1:]
    }
