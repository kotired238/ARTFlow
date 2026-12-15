from tests.conftest import error_fields


def test_epic_crud(client, make):
    org = make.org()
    r = client.post("/api/epics", json={"organization_id": org["id"], "title": "Customer Portal", "description": "d"})
    assert r.status_code == 201
    epic = r.json()
    assert epic["feature_count"] == 0
    assert epic["progress"]["percent"] == 0.0

    r = client.patch(f"/api/epics/{epic['id']}", json={"description": "updated"})
    assert r.json()["description"] == "updated" and r.json()["title"] == "Customer Portal"
    assert client.get(f"/api/epics?organization_id={org['id']}").json()[0]["id"] == epic["id"]
    assert client.get("/api/epics?organization_id=999").json() == []
    assert client.delete(f"/api/epics/{epic['id']}").status_code == 204
    assert client.get(f"/api/epics/{epic['id']}").status_code == 404


def test_epic_validation(client, make):
    org = make.org()
    assert client.post("/api/epics", json={"organization_id": 999, "title": "E"}).status_code == 422
    r = client.post("/api/epics", json={"organization_id": org["id"], "title": " "})
    assert r.status_code == 422 and "title" in error_fields(r)
    assert client.post("/api/epics", json={"organization_id": org["id"], "title": "x" * 201}).status_code == 422


def test_epic_404_and_delete_conflict(client, make):
    assert client.get("/api/epics/999").status_code == 404
    assert client.patch("/api/epics/999", json={"title": "x"}).status_code == 404
    assert client.delete("/api/epics/999").status_code == 404

    epic = make.epic(make.org()["id"])
    make.feature(epic["id"])
    r = client.delete(f"/api/epics/{epic['id']}")
    assert r.status_code == 409 and "feature" in r.json()["detail"]
    assert client.get(f"/api/epics/{epic['id']}").json()["feature_count"] == 1


def test_feature_crud(client, make):
    org = make.org()
    epic = make.epic(org["id"])
    r = client.post("/api/features", json={"epic_id": epic["id"], "title": "Billing History"})
    assert r.status_code == 201
    feature = r.json()
    assert feature["progress"] == {
        "total_items": 0, "done_items": 0, "total_points": 0, "done_points": 0, "percent": 0.0
    }

    other_epic = make.epic(org["id"])
    r = client.patch(f"/api/features/{feature['id']}", json={"epic_id": other_epic["id"], "title": "Invoices"})
    assert r.status_code == 200
    assert r.json()["epic_id"] == other_epic["id"] and r.json()["title"] == "Invoices"
    assert [f["id"] for f in client.get(f"/api/features?epic_id={other_epic['id']}").json()] == [feature["id"]]
    assert client.get(f"/api/features?epic_id={epic['id']}").json() == []
    assert client.delete(f"/api/features/{feature['id']}").status_code == 204
    assert client.get(f"/api/features/{feature['id']}").status_code == 404


def test_feature_invalid_epic(client, make):
    r = client.post("/api/features", json={"epic_id": 999, "title": "F"})
    assert r.status_code == 422 and "epic_id" in error_fields(r)
    feature = make.feature(make.epic(make.org()["id"])["id"])
    assert client.patch(f"/api/features/{feature['id']}", json={"epic_id": 999}).status_code == 422
    assert client.patch(f"/api/features/{feature['id']}", json={"epic_id": None}).status_code == 422


def test_feature_move_to_other_org_epic_blocked_when_items_linked(client, make):
    org = make.org()
    feature = make.feature(make.epic(org["id"])["id"])
    foreign_epic = make.epic(make.org()["id"])
    # No linked items yet: the move is allowed.
    assert client.patch(f"/api/features/{feature['id']}", json={"epic_id": foreign_epic["id"]}).status_code == 200

    home_epic = make.epic(org["id"])
    client.patch(f"/api/features/{feature['id']}", json={"epic_id": home_epic["id"]})
    make.item(make.team(org["id"])["id"], feature_id=feature["id"])
    r = client.patch(f"/api/features/{feature['id']}", json={"epic_id": foreign_epic["id"]})
    assert r.status_code == 422 and "epic_id" in error_fields(r)


def test_feature_404_and_delete_conflict(client, make):
    assert client.get("/api/features/999").status_code == 404
    assert client.patch("/api/features/999", json={"title": "x"}).status_code == 404
    assert client.delete("/api/features/999").status_code == 404

    org = make.org()
    feature = make.feature(make.epic(org["id"])["id"])
    make.item(make.team(org["id"])["id"], feature_id=feature["id"])
    assert client.delete(f"/api/features/{feature['id']}").status_code == 409
