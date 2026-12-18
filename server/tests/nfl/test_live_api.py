"""REST + WebSocket, end to end, with a test-controlled clock."""

import asyncio
from collections.abc import Iterator
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine
from sqlmodel import Session

from fb.app import create_app
from fb.config import Settings
from fb.nfl import ingest
from tests.nfl.fixtures import GAME, Wall, pbp_rows, roster_rows, schedule_row, timeline


@pytest.fixture
def wall() -> Wall:
    return Wall()


@pytest.fixture
def live_client(engine: Engine, wall: Wall) -> Iterator[TestClient]:
    with Session(engine) as s:
        ingest.refresh_catalog(s, [schedule_row()])
        ingest.import_game(
            s, GAME, pbp_rows(), roster_rows(), datetime(2026, 1, 1, tzinfo=UTC),
            make_ref=lambda: "ref123",
        )  # fmt: skip

    async def sleep(_: float) -> None:
        await asyncio.sleep(0.002)  # real time barely moves; the test moves `wall`

    app = create_app(Settings(database_url="sqlite://"), engine=engine, now=wall, sleep=sleep)
    with TestClient(app) as c:
        yield c


def test_games_list(live_client: TestClient) -> None:
    games = live_client.get("/api/games").json()
    assert [g["ref"] for g in games] == ["ref123"]
    assert set(games[0]) == {"ref", "season", "week", "stage", "home", "away", "stadium"}


def test_unknown_game_and_session(live_client: TestClient) -> None:
    assert live_client.post("/api/sessions", json={"game": "nope"}).status_code == 404
    assert live_client.get("/api/sessions/nope").status_code == 404


def test_session_plays_out_live_over_the_socket(live_client: TestClient, wall: Wall) -> None:
    created = live_client.post(
        "/api/sessions", json={"game": "ref123", "speed": 1, "trim": False}
    ).json()
    sid = created["id"]
    plays = len(timeline().plays)
    assert created["plays_total"] == plays and created["game"]["ref"] == "ref123"

    with live_client.websocket_connect("/api/ws") as ws:
        assert ws.receive_json()["type"] == "hello"
        ws.send_json({"type": "join", "session": sid})
        joined = ws.receive_json()
        assert joined["type"] == "session"
        # At game-second 0: only the game start. The clock reads 15:00, stopped.
        assert [p["seq"] for p in joined["plays"]] == [0]
        assert joined["clock"] == {"qtr": 1, "clock": 900.0, "running": False}
        # Down time before the kickoff: the join carries it.
        assert joined["downtime"] == {"key": "change-of-possession", "side": None}
        assert len(joined["roster"]) >= 3

        wall.at = 50.0
        got = [ws.receive_json() for _ in range(5)]
        # The kickoff; the run goes out, down time ends at its snap, and the clock starts.
        assert [m["type"] for m in got] == ["play", "snap", "downtime", "clock", "play"]
        assert got[2] == {
            "type": "downtime", "session": sid, "key": "change-of-possession", "side": None,
            "started": False,
        }  # fmt: skip
        kickoff, snap, _, start, run = got
        assert kickoff["type"] == "play" and kickoff["play"]["kind"] == "kick_off"
        assert start == {"type": "clock", "session": sid, "qtr": 1, "clock": 900.0, "running": True}
        # The run goes out as it is snapped, with its down; its play lands at the whistle.
        assert snap["type"] == "snap" and snap["down"]["seq"] == 2
        assert len(snap["down"]["down"]["players"]) == 22
        assert (
            run["play"]["seq"] == 2 and run["play"]["kind"] == "rush" and "beats" not in run["play"]
        )

        wall.at = timeline().end + 1
        at_start = sum(1 for m in timeline().moments if m.at == 0)
        rest = len(timeline().moments) - at_start - 5
        seen = [ws.receive_json() for _ in range(rest + 1)]
        assert seen[-1] == {"type": "session_ended", "session": sid}
        assert {m["type"] for m in seen} == {"play", "snap", "clock", "downtime", "session_ended"}

    assert live_client.get(f"/api/sessions/{sid}").json()["ended"] is True


def test_speed_change_is_broadcast(live_client: TestClient) -> None:
    sid = live_client.post("/api/sessions", json={"game": "ref123", "trim": False}).json()["id"]
    with live_client.websocket_connect("/api/ws") as ws:
        ws.receive_json()
        ws.send_json({"type": "join", "session": sid})
        ws.receive_json()
        patched = live_client.patch(f"/api/sessions/{sid}", json={"speed": 8}).json()
        assert patched["speed"] == 8
        assert ws.receive_json() == {"type": "speed", "session": sid, "speed": 8.0}


def test_join_unknown_session(live_client: TestClient) -> None:
    with live_client.websocket_connect("/api/ws") as ws:
        ws.receive_json()
        ws.send_json({"type": "join", "session": "nope"})
        assert ws.receive_json() == {"type": "error", "message": "no such session"}
