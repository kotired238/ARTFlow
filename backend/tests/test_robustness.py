"""Inputs that used to crash the API with a 500 instead of a clean 4xx."""

import pytest

from app.routers import organizations
MAX_ID = 2**63 - 1  # SQLite signed 64-bit INTEGER max

TOO_BIG = MAX_ID + 1


@pytest.mark.parametrize(
    "method,url",
    [
        ("GET", f"/api/work-items/{TOO_BIG}"),
        ("PATCH", f"/api/work-items/{TOO_BIG}"),
        ("DELETE", f"/api/teams/{TOO_BIG}"),
        ("GET", f"/api/work-items?sprint_id={TOO_BIG}"),
        ("GET", f"/api/teams?organization_id={TOO_BIG}"),
        ("GET", f"/api/teams/{TOO_BIG}/sprints/1/load"),
        ("GET", "/api/work-items/0"),
        ("GET", "/api/work-items?team_id=-1"),
    ],
)
def test_out_of_range_ids_in_path_or_query_are_422(client, method, url):
    body = {"title": "x"} if method == "PATCH" else None
    r = client.request(method, url, json=body)
    assert r.status_code == 422, r.text


def test_largest_valid_id_is_a_clean_404(client):
    assert client.get(f"/api/work-items/{MAX_ID}").status_code == 404


@pytest.mark.parametrize("field", ["team_id", "sprint_id", "feature_id"])
def test_out_of_range_ids_in_body_are_422(client, make, field):
    team = make.team(make.org()["id"])["id"]
    body = {"type": "Story", "title": "x", "team_id": team, field: TOO_BIG}
    r = client.post("/api/work-items", json=body)
    assert r.status_code == 422 and r.json()["detail"][0]["loc"] == ["body", field]


def test_out_of_range_ids_in_move_and_bulk_are_422(client, make):
    item = make.item(make.team(make.org()["id"])["id"])
    assert client.post(f"/api/work-items/{item['id']}/move", json={"status": "Done", "after_id": TOO_BIG}).status_code == 422
    assert client.post("/api/work-items/bulk-sprint", json={"ids": [TOO_BIG], "sprint_id": None}).status_code == 422


@pytest.mark.parametrize("raw", ["NaN", "Infinity", "-Infinity", "1e309"])
def test_non_finite_floats_are_422_not_500(client, make, raw):
    item = make.item(make.team(make.org()["id"])["id"])
    r = client.patch(
        f"/api/work-items/{item['id']}",
        content=f'{{"rank_order": {raw}}}',
        headers={"Content-Type": "application/json"},
    )
    assert r.status_code == 422
    err = r.json()["detail"][0]
    assert err["loc"] == ["body", "rank_order"]
    assert set(err) == {"type", "loc", "msg"}  # rejected input is not echoed back


def test_validation_errors_keep_loc_and_msg(client):
    r = client.post("/api/organizations", json={"name": ""})
    assert r.status_code == 422
    assert r.json()["detail"][0]["loc"] == ["body", "name"]
    assert r.json()["detail"][0]["msg"]


def test_constraint_race_is_409_not_500(client, monkeypatch):
    client.post("/api/organizations", json={"name": "Dup"})
    # Simulate a concurrent request that passed the pre-check before the first committed.
    monkeypatch.setattr(organizations, "_ensure_unique_name", lambda *a, **k: None)
    r = client.post("/api/organizations", json={"name": "Dup"})
    assert r.status_code == 409
    assert "constraint" in r.json()["detail"]
    # The session is still usable afterwards.
    assert client.get("/api/organizations").status_code == 200
