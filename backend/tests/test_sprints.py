from tests.conftest import error_fields


def test_sprint_crud(client, make):
    org = make.org()
    r = client.post(
        "/api/sprints",
        json={
            "organization_id": org["id"],
            "name": "Sprint 26.24",
            "start_date": "2026-12-07",
            "end_date": "2026-12-20",
        },
    )
    assert r.status_code == 201
    sprint = r.json()
    assert sprint["status"] == "Planned"

    r = client.patch(f"/api/sprints/{sprint['id']}", json={"status": "Active"})
    assert r.json()["status"] == "Active"
    assert client.get(f"/api/sprints/{sprint['id']}").json()["status"] == "Active"
    assert client.delete(f"/api/sprints/{sprint['id']}").status_code == 204
    assert client.get(f"/api/sprints/{sprint['id']}").status_code == 404


def test_single_day_sprint_allowed(make):
    make.sprint(make.org()["id"], start_date="2026-12-07", end_date="2026-12-07")


def test_end_before_start_rejected_on_create(client, make):
    org = make.org()
    r = client.post(
        "/api/sprints",
        json={"organization_id": org["id"], "name": "S", "start_date": "2026-12-20", "end_date": "2026-12-07"},
    )
    assert r.status_code == 422


def test_end_before_start_rejected_on_patch_against_stored_dates(client, make):
    sprint = make.sprint(make.org()["id"], start_date="2026-12-07", end_date="2026-12-20")
    r = client.patch(f"/api/sprints/{sprint['id']}", json={"end_date": "2026-12-01"})
    assert r.status_code == 422 and "end_date" in error_fields(r)
    r = client.patch(f"/api/sprints/{sprint['id']}", json={"start_date": "2026-12-25"})
    assert r.status_code == 422 and "start_date" in error_fields(r)
    # Both moved together is fine.
    r = client.patch(f"/api/sprints/{sprint['id']}", json={"start_date": "2026-12-21", "end_date": "2027-01-03"})
    assert r.status_code == 200
    assert client.get(f"/api/sprints/{sprint['id']}").json()["start_date"] == "2026-12-21"


def test_invalid_values(client, make):
    org = make.org()
    base = {"organization_id": org["id"], "name": "S", "start_date": "2026-12-07", "end_date": "2026-12-20"}
    assert client.post("/api/sprints", json={**base, "status": "Done"}).status_code == 422
    assert client.post("/api/sprints", json={**base, "start_date": "not-a-date"}).status_code == 422
    assert client.post("/api/sprints", json={**base, "organization_id": 999}).status_code == 422
    missing = dict(base)
    del missing["end_date"]
    assert client.post("/api/sprints", json=missing).status_code == 422


def test_list_filters_and_order(client, make):
    org, other = make.org(), make.org()
    later = make.sprint(org["id"], start_date="2026-12-21", end_date="2027-01-03")
    earlier = make.sprint(org["id"], start_date="2026-12-07", end_date="2026-12-20", status="Active")
    make.sprint(other["id"])

    ids = [s["id"] for s in client.get(f"/api/sprints?organization_id={org['id']}").json()]
    assert ids == [earlier["id"], later["id"]]
    active = client.get("/api/sprints?status=Active").json()
    assert [s["id"] for s in active] == [earlier["id"]]
    assert client.get("/api/sprints?status=Bogus").status_code == 422


def test_missing_sprint_404(client):
    assert client.get("/api/sprints/999").status_code == 404
    assert client.patch("/api/sprints/999", json={"name": "x"}).status_code == 404
    assert client.delete("/api/sprints/999").status_code == 404


def test_delete_blocked_by_work_items(client, make):
    org = make.org()
    sprint = make.sprint(org["id"])
    make.item(make.team(org["id"])["id"], sprint_id=sprint["id"])
    assert client.delete(f"/api/sprints/{sprint['id']}").status_code == 409
