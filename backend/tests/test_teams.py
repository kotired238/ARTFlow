from tests.conftest import error_fields


def test_team_crud(client, make):
    org = make.org()
    r = client.post("/api/teams", json={"organization_id": org["id"], "name": "Phoenix", "sprint_capacity": 40})
    assert r.status_code == 201
    team = r.json()
    assert team["sprint_capacity"] == 40

    r = client.patch(f"/api/teams/{team['id']}", json={"sprint_capacity": 0})
    assert r.status_code == 200 and r.json()["sprint_capacity"] == 0
    assert client.get(f"/api/teams/{team['id']}").json()["name"] == "Phoenix"
    assert client.delete(f"/api/teams/{team['id']}").status_code == 204
    assert client.get(f"/api/teams/{team['id']}").status_code == 404


def test_capacity_defaults_to_zero(client, make):
    org = make.org()
    r = client.post("/api/teams", json={"organization_id": org["id"], "name": "T"})
    assert r.json()["sprint_capacity"] == 0


def test_list_filter_by_org(client, make):
    a, b = make.org(), make.org()
    ta = make.team(a["id"])
    make.team(b["id"])
    assert len(client.get("/api/teams").json()) == 2
    assert [t["id"] for t in client.get(f"/api/teams?organization_id={a['id']}").json()] == [ta["id"]]


def test_negative_or_bad_capacity(client, make):
    org = make.org()
    for bad in (-1, 1001, "lots", 2.5):
        r = client.post("/api/teams", json={"organization_id": org["id"], "name": "T", "sprint_capacity": bad})
        assert r.status_code == 422, bad
        assert "sprint_capacity" in error_fields(r)
    team = make.team(org["id"])
    assert client.patch(f"/api/teams/{team['id']}", json={"sprint_capacity": -5}).status_code == 422
    assert client.patch(f"/api/teams/{team['id']}", json={"sprint_capacity": None}).status_code == 422


def test_invalid_organization_fk(client):
    r = client.post("/api/teams", json={"organization_id": 999, "name": "T"})
    assert r.status_code == 422
    assert "organization_id" in error_fields(r)
    assert client.post("/api/teams", json={"organization_id": 0, "name": "T"}).status_code == 422


def test_cannot_move_team_between_orgs(client, make):
    org, other = make.org(), make.org()
    team = make.team(org["id"])
    assert client.patch(f"/api/teams/{team['id']}", json={"organization_id": other["id"]}).status_code == 422


def test_duplicate_team_name_scoped_to_org(client, make):
    a, b = make.org(), make.org()
    make.team(a["id"], name="Atlas")
    assert client.post("/api/teams", json={"organization_id": a["id"], "name": "Atlas"}).status_code == 409
    assert client.post("/api/teams", json={"organization_id": b["id"], "name": "Atlas"}).status_code == 201
    other = make.team(a["id"], name="Orion")
    assert client.patch(f"/api/teams/{other['id']}", json={"name": "Atlas"}).status_code == 409


def test_missing_team_404(client):
    assert client.get("/api/teams/999").status_code == 404
    assert client.patch("/api/teams/999", json={"name": "x"}).status_code == 404
    assert client.delete("/api/teams/999").status_code == 404


def test_delete_blocked_by_work_items(client, make):
    team = make.team(make.org()["id"])
    make.item(team["id"])
    r = client.delete(f"/api/teams/{team['id']}")
    assert r.status_code == 409 and "work item" in r.json()["detail"]


def test_sprint_load(client, make):
    org = make.org()
    team = make.team(org["id"], sprint_capacity=10)
    sprint = make.sprint(org["id"])
    make.item(team["id"], sprint_id=sprint["id"], story_points=5, status="Done")
    make.item(team["id"], sprint_id=sprint["id"], story_points=8)
    make.item(team["id"], sprint_id=sprint["id"])  # unestimated counts as 0
    make.item(team["id"], story_points=13)  # not in sprint

    r = client.get(f"/api/teams/{team['id']}/sprints/{sprint['id']}/load")
    assert r.status_code == 200
    assert r.json() == {
        "team_id": team["id"],
        "sprint_id": sprint["id"],
        "sprint_capacity": 10,
        "committed_points": 13,
        "done_points": 5,
        "item_count": 3,
        "utilization_percent": 130.0,
        "over_capacity": True,
    }


def test_sprint_load_edge_cases(client, make):
    org = make.org()
    team = make.team(org["id"], sprint_capacity=0)
    sprint = make.sprint(org["id"])
    load = client.get(f"/api/teams/{team['id']}/sprints/{sprint['id']}/load").json()
    assert load["committed_points"] == 0 and load["utilization_percent"] == 0.0
    assert load["over_capacity"] is False

    foreign_sprint = make.sprint(make.org()["id"])
    assert client.get(f"/api/teams/{team['id']}/sprints/{foreign_sprint['id']}/load").status_code == 404
    assert client.get(f"/api/teams/999/sprints/{sprint['id']}/load").status_code == 404
    assert client.get(f"/api/teams/{team['id']}/sprints/999/load").status_code == 404
