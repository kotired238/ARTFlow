def test_preflight_allows_vite_dev_origin(client):
    r = client.options(
        "/api/work-items/1",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "PATCH",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert r.status_code == 200
    assert r.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert "PATCH" in r.headers["access-control-allow-methods"]


def test_simple_request_gets_cors_header(client):
    r = client.get("/api/organizations", headers={"Origin": "http://127.0.0.1:5173"})
    assert r.headers["access-control-allow-origin"] == "http://127.0.0.1:5173"


def test_unknown_origin_not_allowed(client):
    r = client.get("/api/organizations", headers={"Origin": "http://evil.example"})
    assert "access-control-allow-origin" not in r.headers
