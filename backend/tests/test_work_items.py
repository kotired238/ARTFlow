import pytest

from tests.conftest import error_fields


@pytest.fixture
def ctx(make):
    org = make.org()
    team = make.team(org["id"])
    sprint = make.sprint(org["id"])
    feature = make.feature(make.epic(org["id"])["id"])
    return {"org": org, "team": team, "sprint": sprint, "feature": feature}


def test_create_full_item(client, ctx):
    body = {
        "type": "Enabler",
        "title": "Provision Prometheus storage",
        "description": "Long-term metrics",
        "story_points": 8,
        "status": "In Progress",
        "assignee": "Hannah Kim",
        "rank_order": 2500.5,
        "team_id": ctx["team"]["id"],
        "sprint_id": ctx["sprint"]["id"],
        "feature_id": ctx["feature"]["id"],
    }
    r = client.post("/api/work-items", json=body)
    assert r.status_code == 201
    item = r.json()
    for key, value in body.items():
        assert item[key] == value
    assert client.get(f"/api/work-items/{item['id']}").json() == item


def test_defaults(make, ctx):
    item = make.item(ctx["team"]["id"])
    assert item["status"] == "Backlog"
    assert item["story_points"] is None and item["assignee"] is None
    assert item["sprint_id"] is None and item["feature_id"] is None
    assert item["description"] == ""


def test_zero_points_allowed(make, ctx):
    assert make.item(ctx["team"]["id"], story_points=0)["story_points"] == 0


@pytest.mark.parametrize("points", [-1, -13, 101, 2.5, "five"])
def test_invalid_story_points(client, ctx, points):
    r = client.post("/api/work-items", json={"type": "Story", "title": "T", "team_id": ctx["team"]["id"], "story_points": points})
    assert r.status_code == 422
    assert "story_points" in error_fields(r)


def test_negative_points_on_patch(client, make, ctx):
    item = make.item(ctx["team"]["id"], story_points=3)
    r = client.patch(f"/api/work-items/{item['id']}", json={"story_points": -2})
    assert r.status_code == 422
    assert client.get(f"/api/work-items/{item['id']}").json()["story_points"] == 3


@pytest.mark.parametrize(
    "override",
    [
        {"type": "Task"},
        {"status": "Doing"},
        {"status": "in progress"},
        {"title": ""},
        {"title": "x" * 201},
        {"assignee": ""},
        {"rank_order": "first"},
        {"unexpected": True},
    ],
)
def test_field_validation(client, ctx, override):
    body = {"type": "Story", "title": "T", "team_id": ctx["team"]["id"], **override}
    assert client.post("/api/work-items", json=body).status_code == 422


def test_required_fields(client, ctx):
    assert client.post("/api/work-items", json={"title": "T", "team_id": ctx["team"]["id"]}).status_code == 422
    assert client.post("/api/work-items", json={"type": "Bug", "title": "T"}).status_code == 422


@pytest.mark.parametrize("field", ["team_id", "sprint_id", "feature_id"])
def test_invalid_foreign_keys_on_create(client, ctx, field):
    body = {"type": "Story", "title": "T", "team_id": ctx["team"]["id"], field: 999}
    r = client.post("/api/work-items", json=body)
    assert r.status_code == 422
    assert field in error_fields(r)


@pytest.mark.parametrize("field", ["team_id", "sprint_id", "feature_id"])
def test_invalid_foreign_keys_on_patch(client, make, ctx, field):
    item = make.item(ctx["team"]["id"])
    r = client.patch(f"/api/work-items/{item['id']}", json={field: 999})
    assert r.status_code == 422 and field in error_fields(r)


def test_cross_org_links_rejected(client, make, ctx):
    other = make.org()
    foreign_sprint = make.sprint(other["id"])
    foreign_feature = make.feature(make.epic(other["id"])["id"])
    base = {"type": "Story", "title": "T", "team_id": ctx["team"]["id"]}

    r = client.post("/api/work-items", json={**base, "sprint_id": foreign_sprint["id"]})
    assert r.status_code == 422 and "sprint_id" in error_fields(r)
    r = client.post("/api/work-items", json={**base, "feature_id": foreign_feature["id"]})
    assert r.status_code == 422 and "feature_id" in error_fields(r)

    # Moving an item to a team in another org while it keeps this org's sprint.
    item = make.item(ctx["team"]["id"], sprint_id=ctx["sprint"]["id"])
    foreign_team = make.team(other["id"])
    r = client.patch(f"/api/work-items/{item['id']}", json={"team_id": foreign_team["id"]})
    assert r.status_code == 422 and "sprint_id" in error_fields(r)
    # Allowed if the sprint is cleared in the same request.
    r = client.patch(f"/api/work-items/{item['id']}", json={"team_id": foreign_team["id"], "sprint_id": None})
    assert r.status_code == 200


def test_patch_updates_and_unlinks(client, make, ctx):
    item = make.item(
        ctx["team"]["id"], sprint_id=ctx["sprint"]["id"], feature_id=ctx["feature"]["id"],
        assignee="Maya", story_points=5,
    )
    r = client.patch(
        f"/api/work-items/{item['id']}",
        json={"status": "Review", "sprint_id": None, "feature_id": None, "assignee": None, "story_points": None},
    )
    assert r.status_code == 200
    data = r.json()
    assert data["status"] == "Review"
    assert data["sprint_id"] is None and data["feature_id"] is None
    assert data["assignee"] is None and data["story_points"] is None
    assert data["title"] == item["title"]  # untouched


@pytest.mark.parametrize("field", ["team_id", "type", "title", "status", "rank_order"])
def test_patch_null_on_required_field_rejected(client, make, ctx, field):
    item = make.item(ctx["team"]["id"])
    assert client.patch(f"/api/work-items/{item['id']}", json={field: None}).status_code == 422


def test_missing_item_404(client):
    assert client.get("/api/work-items/999").status_code == 404
    assert client.patch("/api/work-items/999", json={"title": "x"}).status_code == 404
    assert client.delete("/api/work-items/999").status_code == 404


def test_delete(client, make, ctx):
    item = make.item(ctx["team"]["id"])
    assert client.delete(f"/api/work-items/{item['id']}").status_code == 204
    assert client.get(f"/api/work-items/{item['id']}").status_code == 404
    assert client.delete(f"/api/work-items/{item['id']}").status_code == 404


def test_default_rank_appends_per_team(client, make, ctx):
    team = ctx["team"]["id"]
    other_team = make.team(ctx["org"]["id"])["id"]
    a = make.item(team)
    b = make.item(team)
    c = make.item(other_team)
    assert a["rank_order"] == 1000.0
    assert b["rank_order"] == 2000.0
    assert c["rank_order"] == 1000.0  # ranks are per team
    d = make.item(team, rank_order=-50)  # explicit rank wins
    assert d["rank_order"] == -50
    assert make.item(team)["rank_order"] == 3000.0


def test_list_sorted_by_rank(client, make, ctx):
    team = ctx["team"]["id"]
    first = make.item(team, rank_order=10)
    third = make.item(team, rank_order=30)
    second = make.item(team, rank_order=20)
    tie = make.item(team, rank_order=20)  # ties broken by id
    ids = [i["id"] for i in client.get(f"/api/work-items?team_id={team}").json()]
    assert ids == [first["id"], second["id"], tie["id"], third["id"]]

    client.patch(f"/api/work-items/{third['id']}", json={"rank_order": 5})
    ids = [i["id"] for i in client.get(f"/api/work-items?team_id={team}").json()]
    assert ids[0] == third["id"]


def test_list_filters(client, make, ctx):
    team = ctx["team"]["id"]
    in_sprint = make.item(team, sprint_id=ctx["sprint"]["id"], type="Bug", status="Done", assignee="Wei")
    in_feature = make.item(team, feature_id=ctx["feature"]["id"], status="Ready")
    other_team_item = make.item(make.team(ctx["org"]["id"])["id"])

    def ids(query: str) -> list[int]:
        r = client.get(f"/api/work-items?{query}")
        assert r.status_code == 200
        return [i["id"] for i in r.json()]

    assert ids(f"team_id={team}") == [in_sprint["id"], in_feature["id"]]
    assert ids(f"sprint_id={ctx['sprint']['id']}") == [in_sprint["id"]]
    assert ids(f"feature_id={ctx['feature']['id']}") == [in_feature["id"]]
    assert ids("status=Done") == [in_sprint["id"]]
    assert ids("status=Ready&type=Story") == [in_feature["id"]]
    assert ids("type=Bug&assignee=Wei") == [in_sprint["id"]]
    assert other_team_item["id"] in ids("")
    assert ids("team_id=999") == []
    assert client.get("/api/work-items?status=Nope").status_code == 422
    assert client.get("/api/work-items?type=Epic").status_code == 422


def test_status_with_space_round_trips(client, make, ctx):
    item = make.item(ctx["team"]["id"], status="In Progress")
    assert client.get("/api/work-items?status=In%20Progress").json()[0]["id"] == item["id"]
