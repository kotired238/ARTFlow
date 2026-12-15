import pytest


@pytest.fixture
def setup(make):
    org = make.org()
    team = make.team(org["id"])
    epic = make.epic(org["id"])
    return {"org": org, "team": team["id"], "epic": epic, "make": make}


def progress(client, kind: str, obj_id: int) -> dict:
    return client.get(f"/api/{kind}/{obj_id}").json()["progress"]


def test_empty_feature_is_zero(client, setup):
    f = setup["make"].feature(setup["epic"]["id"])
    assert progress(client, "features", f["id"])["percent"] == 0.0


def test_points_weighted_percent(client, setup):
    make, team = setup["make"], setup["team"]
    f = make.feature(setup["epic"]["id"])
    make.item(team, feature_id=f["id"], story_points=5, status="Done")
    make.item(team, feature_id=f["id"], story_points=3, status="Done")
    make.item(team, feature_id=f["id"], story_points=8, status="In Progress")
    make.item(team, feature_id=f["id"], status="Review")  # unestimated
    assert progress(client, "features", f["id"]) == {
        "total_items": 4,
        "done_items": 2,
        "total_points": 16,
        "done_points": 8,
        "percent": 50.0,
    }


def test_falls_back_to_item_counts_without_points(client, setup):
    make, team = setup["make"], setup["team"]
    f = make.feature(setup["epic"]["id"])
    make.item(team, feature_id=f["id"], status="Done")
    make.item(team, feature_id=f["id"])
    make.item(team, feature_id=f["id"], story_points=0)
    p = progress(client, "features", f["id"])
    assert p["total_points"] == 0
    assert p["percent"] == 33.3


def test_epic_aggregates_features(client, setup):
    make, team = setup["make"], setup["team"]
    epic = setup["epic"]["id"]
    f1 = make.feature(epic)
    f2 = make.feature(epic)
    make.feature(epic)  # empty feature adds nothing
    make.item(team, feature_id=f1["id"], story_points=4, status="Done")
    make.item(team, feature_id=f2["id"], story_points=6)
    make.item(team, story_points=100, status="Done")  # unlinked item ignored

    other_epic = make.epic(setup["org"]["id"])
    make.item(team, feature_id=make.feature(other_epic["id"])["id"], story_points=9, status="Done")

    e = client.get(f"/api/epics/{epic}").json()
    assert e["feature_count"] == 3
    assert e["progress"] == {
        "total_items": 2, "done_items": 1, "total_points": 10, "done_points": 4, "percent": 40.0
    }

    listed = {x["id"]: x for x in client.get("/api/epics").json()}
    assert listed[epic]["progress"]["percent"] == 40.0
    assert listed[other_epic["id"]]["progress"]["percent"] == 100.0

    feats = {x["id"]: x["progress"]["percent"] for x in client.get(f"/api/features?epic_id={epic}").json()}
    assert feats[f1["id"]] == 100.0 and feats[f2["id"]] == 0.0


def test_rollup_updates_after_status_change(client, setup):
    make, team = setup["make"], setup["team"]
    f = make.feature(setup["epic"]["id"])
    item = make.item(team, feature_id=f["id"], story_points=5)
    make.item(team, feature_id=f["id"], story_points=5, status="Done")
    assert progress(client, "features", f["id"])["percent"] == 50.0

    client.patch(f"/api/work-items/{item['id']}", json={"status": "Done"})
    assert progress(client, "features", f["id"])["percent"] == 100.0
    assert progress(client, "epics", setup["epic"]["id"])["percent"] == 100.0

    client.patch(f"/api/work-items/{item['id']}", json={"feature_id": None})
    assert progress(client, "features", f["id"])["total_items"] == 1
