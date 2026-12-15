import pytest

from tests.conftest import error_fields


@pytest.fixture
def board(make):
    """Team with three Backlog items (ranks 1000/2000/3000) and one Done item."""
    org = make.org()
    team = make.team(org["id"])["id"]
    a, b, c = (make.item(team, title=t) for t in "ABC")
    done = make.item(team, title="D", status="Done")
    return {"org": org, "team": team, "a": a, "b": b, "c": c, "done": done, "make": make}


def move(client, item_id, status, after_id=None):
    return client.post(f"/api/work-items/{item_id}/move", json={"status": status, "after_id": after_id})


def column(client, team, status):
    return [i["title"] for i in client.get(f"/api/work-items?team_id={team}&status={status}").json()]


def test_move_to_top_of_column(client, board):
    r = move(client, board["c"]["id"], "Backlog", None)
    assert r.status_code == 200
    assert r.json()["rank_order"] < board["a"]["rank_order"]
    assert column(client, board["team"], "Backlog") == ["C", "A", "B"]


def test_move_between_items(client, board):
    r = move(client, board["c"]["id"], "Backlog", board["a"]["id"])
    assert r.json()["rank_order"] == 1500.0
    assert column(client, board["team"], "Backlog") == ["A", "C", "B"]


def test_move_to_end(client, board):
    move(client, board["a"]["id"], "Backlog", board["c"]["id"])
    assert column(client, board["team"], "Backlog") == ["B", "C", "A"]


def test_move_across_columns_persists_status(client, board):
    r = move(client, board["b"]["id"], "In Progress", None)
    assert r.json()["status"] == "In Progress"
    assert column(client, board["team"], "Backlog") == ["A", "C"]
    assert column(client, board["team"], "In Progress") == ["B"]

    # Into Done directly after the existing Done item.
    move(client, board["a"]["id"], "Done", board["done"]["id"])
    assert column(client, board["team"], "Done") == ["D", "A"]
    assert client.get(f"/api/work-items/{board['a']['id']}").json()["status"] == "Done"


def test_move_only_item_in_team(client, make):
    team = make.team(make.org()["id"])["id"]
    only = make.item(team)
    r = move(client, only["id"], "Review", None)
    assert r.status_code == 200 and r.json()["rank_order"] == 1000.0


def test_rebalances_when_gap_exhausted(client, board):
    a, b, c = board["a"], board["b"], board["c"]
    client.patch(f"/api/work-items/{b['id']}", json={"rank_order": 1000.0000001})
    r = move(client, c["id"], "Backlog", a["id"])
    assert r.status_code == 200
    assert column(client, board["team"], "Backlog") == ["A", "C", "B"]
    ranks = [i["rank_order"] for i in client.get(f"/api/work-items?team_id={board['team']}").json()]
    assert ranks == sorted(ranks) and len(set(ranks)) == len(ranks)


def test_rebalances_on_tied_ranks(client, board):
    a, b, c = board["a"], board["b"], board["c"]
    client.patch(f"/api/work-items/{b['id']}", json={"rank_order": a["rank_order"]})
    move(client, c["id"], "Backlog", a["id"])
    assert column(client, board["team"], "Backlog") == ["A", "C", "B"]


def test_repeated_moves_keep_order(client, board):
    # Repeatedly inserting into the same slot halves the gap each time.
    for _ in range(60):
        move(client, board["c"]["id"], "Backlog", board["a"]["id"])
        move(client, board["c"]["id"], "Backlog", board["b"]["id"])
        move(client, board["b"]["id"], "Backlog", board["a"]["id"])
    assert column(client, board["team"], "Backlog")[0] == "A"


def test_move_errors(client, board, make):
    item = board["a"]["id"]
    r = move(client, item, "Backlog", item)
    assert r.status_code == 422 and "after_id" in error_fields(r)
    r = move(client, item, "Backlog", 999)
    assert r.status_code == 422 and "after_id" in error_fields(r)

    other_team_item = make.item(make.team(board["org"]["id"])["id"])
    r = move(client, item, "Backlog", other_team_item["id"])
    assert r.status_code == 422 and "different team" in r.json()["detail"][0]["msg"]

    assert move(client, item, "Doing", None).status_code == 422
    assert client.post(f"/api/work-items/{item}/move", json={"after_id": None}).status_code == 422
    assert move(client, 999, "Backlog", None).status_code == 404
    # Nothing changed after the failed moves.
    assert column(client, board["team"], "Backlog") == ["A", "B", "C"]
