import pytest

from tests.conftest import error_fields


@pytest.fixture
def org_ctx(make):
    org = make.org()
    team = make.team(org["id"])["id"]
    sprint = make.sprint(org["id"])
    return {"org": org["id"], "team": team, "sprint": sprint["id"], "make": make}


def titles(client, query: str) -> list[str]:
    r = client.get(f"/api/work-items?{query}")
    assert r.status_code == 200, r.text
    return [i["title"] for i in r.json()]


# ---------------------------------------------------------------- search
def test_search_matches_title_and_description_case_insensitively(client, org_ctx):
    make, team = org_ctx["make"], org_ctx["team"]
    make.item(team, title="Invoice PDF export")
    make.item(team, title="Login page", description="Show the latest INVOICE total")
    make.item(team, title="Unrelated")
    assert titles(client, "q=invoice") == ["Invoice PDF export", "Login page"]
    assert titles(client, "q=pdf%20EXP") == ["Invoice PDF export"]
    assert titles(client, "q=nothing-matches") == []


def test_search_treats_like_wildcards_literally(client, org_ctx):
    make, team = org_ctx["make"], org_ctx["team"]
    make.item(team, title="Reach 100% coverage")
    make.item(team, title="Reach 1000 users")
    make.item(team, title="rename snake_case fields")
    make.item(team, title="rename snakeXcase fields")
    assert titles(client, "q=100%25") == ["Reach 100% coverage"]
    assert titles(client, "q=snake_case") == ["rename snake_case fields"]
    assert titles(client, "q=%5C") == []  # a lone backslash matches nothing, no error


def test_blank_search_is_ignored_and_long_search_rejected(client, org_ctx):
    org_ctx["make"].item(org_ctx["team"], title="A")
    assert titles(client, "q=%20%20") == ["A"]
    assert titles(client, "q=") == ["A"]
    assert client.get("/api/work-items?q=" + "x" * 201).status_code == 422


# ------------------------------------------------------- unscheduled / org
def test_unscheduled_filter(client, org_ctx):
    make, team, sprint = org_ctx["make"], org_ctx["team"], org_ctx["sprint"]
    make.item(team, title="Planned", sprint_id=sprint)
    make.item(team, title="Loose")
    assert titles(client, "unscheduled=true") == ["Loose"]
    assert titles(client, "unscheduled=false") == ["Planned", "Loose"]
    r = client.get(f"/api/work-items?unscheduled=true&sprint_id={sprint}")
    assert r.status_code == 422 and r.json()["detail"][0]["loc"] == ["query", "unscheduled"]


def test_no_feature_filter(client, org_ctx):
    make, team = org_ctx["make"], org_ctx["team"]
    feature = make.feature(make.epic(org_ctx["org"])["id"])
    make.item(team, title="Linked", feature_id=feature["id"])
    make.item(team, title="Orphan")
    assert titles(client, "no_feature=true") == ["Orphan"]
    r = client.get(f"/api/work-items?no_feature=true&feature_id={feature['id']}")
    assert r.status_code == 422 and r.json()["detail"][0]["loc"] == ["query", "no_feature"]


def test_organization_scope(client, make):
    a, b = make.org(), make.org()
    make.item(make.team(a["id"])["id"], title="A item")
    make.item(make.team(b["id"])["id"], title="B item")
    assert titles(client, f"organization_id={a['id']}") == ["A item"]
    assert titles(client, f"organization_id={b['id']}&q=item") == ["B item"]
    assert titles(client, "organization_id=999") == []


def test_filters_combine(client, org_ctx):
    make, team = org_ctx["make"], org_ctx["team"]
    make.item(team, title="Bug in search", type="Bug")
    make.item(team, title="Story about search", status="Ready")
    make.item(team, title="Bug elsewhere", type="Bug")
    query = f"organization_id={org_ctx['org']}&unscheduled=true&type=Bug&q=search"
    assert titles(client, query) == ["Bug in search"]


# ---------------------------------------------------------------- bulk
def bulk(client, ids, sprint_id):
    return client.post("/api/work-items/bulk-sprint", json={"ids": ids, "sprint_id": sprint_id})


def test_bulk_assign_and_unschedule(client, org_ctx):
    make, team, sprint = org_ctx["make"], org_ctx["team"], org_ctx["sprint"]
    a, _b, c = (make.item(team, title=t, status="Ready") for t in "ABC")
    r = bulk(client, [c["id"], a["id"]], sprint)
    assert r.status_code == 200
    assert [i["id"] for i in r.json()] == [c["id"], a["id"]]  # request order
    assert all(i["sprint_id"] == sprint for i in r.json())
    assert all(i["status"] == "Ready" for i in r.json())  # untouched
    assert r.json()[0]["rank_order"] == c["rank_order"]
    assert titles(client, f"sprint_id={sprint}") == ["A", "C"]
    assert titles(client, "unscheduled=true") == ["B"]

    r = bulk(client, [a["id"]], None)
    assert r.status_code == 200 and r.json()[0]["sprint_id"] is None
    assert titles(client, "unscheduled=true") == ["A", "B"]


def test_bulk_is_all_or_nothing(client, org_ctx):
    make, team, sprint = org_ctx["make"], org_ctx["team"], org_ctx["sprint"]
    a = make.item(team, title="A")
    r = bulk(client, [a["id"], 998, 999], sprint)
    assert r.status_code == 422 and "ids" in error_fields(r)
    assert "998, 999" in r.json()["detail"][0]["msg"]
    assert client.get(f"/api/work-items/{a['id']}").json()["sprint_id"] is None


def test_bulk_rejects_cross_org_sprint(client, org_ctx, make):
    team, sprint = org_ctx["team"], org_ctx["sprint"]
    mine = make.item(team, title="Mine")
    other_team = make.team(make.org()["id"])["id"]
    theirs = make.item(other_team, title="Theirs")
    r = bulk(client, [mine["id"], theirs["id"]], sprint)
    assert r.status_code == 422 and "sprint_id" in error_fields(r)
    assert str(theirs["id"]) in r.json()["detail"][0]["msg"]
    assert client.get(f"/api/work-items/{mine['id']}").json()["sprint_id"] is None
    # Unscheduling across orgs is fine: there's no sprint to conflict with.
    assert bulk(client, [mine["id"], theirs["id"]], None).status_code == 200


@pytest.mark.parametrize(
    "body",
    [
        {"ids": [], "sprint_id": None},
        {"ids": [1, 1], "sprint_id": None},
        {"ids": list(range(1, 502)), "sprint_id": None},
        {"ids": [1]},  # sprint_id must be explicit
        {"ids": [0], "sprint_id": None},
        {"ids": [1], "sprint_id": None, "extra": 1},
    ],
)
def test_bulk_validation(client, org_ctx, body):
    org_ctx["make"].item(org_ctx["team"])
    assert client.post("/api/work-items/bulk-sprint", json=body).status_code == 422


def test_bulk_unknown_sprint(client, org_ctx):
    a = org_ctx["make"].item(org_ctx["team"])
    r = bulk(client, [a["id"]], 999)
    assert r.status_code == 422 and "sprint_id" in error_fields(r)
