from tests.conftest import error_fields


def test_create_get_list_update_delete(client):
    r = client.post("/api/organizations", json={"name": "  Acme ART  "})
    assert r.status_code == 201
    org = r.json()
    assert org["name"] == "Acme ART"  # whitespace stripped
    assert {"id", "created_at", "updated_at"} <= org.keys()

    assert client.get(f"/api/organizations/{org['id']}").json()["name"] == "Acme ART"
    assert [o["id"] for o in client.get("/api/organizations").json()] == [org["id"]]

    r = client.patch(f"/api/organizations/{org['id']}", json={"name": "Acme Release Train"})
    assert r.status_code == 200
    assert r.json()["name"] == "Acme Release Train"
    assert r.json()["updated_at"] >= org["updated_at"]

    assert client.delete(f"/api/organizations/{org['id']}").status_code == 204
    assert client.get(f"/api/organizations/{org['id']}").status_code == 404


def test_missing_ids_return_404(client):
    assert client.get("/api/organizations/999").status_code == 404
    assert client.patch("/api/organizations/999", json={"name": "x"}).status_code == 404
    assert client.delete("/api/organizations/999").status_code == 404


def test_name_validation(client):
    for bad in ["", "   ", "x" * 121]:
        r = client.post("/api/organizations", json={"name": bad})
        assert r.status_code == 422, bad
        assert "name" in error_fields(r)
    assert client.post("/api/organizations", json={}).status_code == 422
    assert client.post("/api/organizations", json={"name": 42}).status_code == 422


def test_unknown_fields_rejected(client):
    r = client.post("/api/organizations", json={"name": "A", "bogus": 1})
    assert r.status_code == 422


def test_patch_null_name_rejected(client, make):
    org = make.org()
    assert client.patch(f"/api/organizations/{org['id']}", json={"name": None}).status_code == 422


def test_duplicate_name_conflict(client, make):
    a = make.org(name="Alpha")
    make.org(name="Beta")
    assert client.post("/api/organizations", json={"name": "Alpha"}).status_code == 409
    assert client.patch(f"/api/organizations/{a['id']}", json={"name": "Beta"}).status_code == 409
    # Renaming to its own current name is fine.
    assert client.patch(f"/api/organizations/{a['id']}", json={"name": "Alpha"}).status_code == 200


def test_delete_blocked_by_children(client, make):
    for child in ("team", "sprint", "epic"):
        org = make.org()
        getattr(make, child)(org["id"])
        r = client.delete(f"/api/organizations/{org['id']}")
        assert r.status_code == 409, child
        assert child in r.json()["detail"]
