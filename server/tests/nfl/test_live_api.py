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
from tests.nfl.fixtures import pbp_rows, roster_rows, schedule_row


class Clock:
    def __init__(self) -> None:
        self.now = 0.0

    def __call__(self) -> float:
        return self.now


@pytest.fixture
def clock() -> Clock:
    return Clock()


@pytest.fixture
def live_client(engine: Engine, clock: Clock) -> Iterator[TestClient]:
    with Session(engine) as s:
        ingest.refresh_catalog(s, [schedule_row()])
        ingest.import_game(
            s,
            "2019_05_OAK_CHI",
            pbp_rows(),
            roster_rows(),
            datetime(2026, 1, 1, tzinfo=UTC),
            make_ref=lambda: "ref123",
        )

    async def sleep(_: float) -> None:
        await asyncio.sleep(0.002)  # real time barely moves; the test moves `clock`

    app = create_app(
        Settings(database_url="sqlite://"), engine=engine, monotonic=clock, sleep=sleep
    )
    with TestClient(app) as c:
        yield c


def test_games_list(live_client: TestClient) -> None:
    games = live_client.get("/api/games").json()
    assert [g["ref"] for g in games] == ["ref123"]
    assert set(games[0]) == {"ref", "season", "week", "stage", "home", "away", "stadium"}


def test_unknown_game_and_session(live_client: TestClient) -> None:
    assert live_client.post("/api/sessions", json={"game": "nope"}).status_code == 404
    assert live_client.get("/api/sessions/nope").status_code == 404


def test_session_plays_out_live_over_the_socket(live_client: TestClient, clock: Clock) -> None:
    created = live_client.post("/api/sessions", json={"game": "ref123", "speed": 1}).json()
    sid = created["id"]
    assert created["plays_total"] == 3 and created["game"]["ref"] == "ref123"

    with live_client.websocket_connect("/api/ws") as ws:
        assert ws.receive_json()["type"] == "hello"
        ws.send_json({"type": "join", "session": sid})
        joined = ws.receive_json()
        assert joined["type"] == "session"
        # At game-second 0 only the two untimed/opening plays are due; the run (46.5 s) is not.
        assert [p["seq"] for p in joined["plays"]] == [0, 1]
        assert len(joined["roster"]) >= 3

        clock.now = 60.0
        play = ws.receive_json()
        assert play == {"type": "play", "session": sid, "play": play["play"]}
        assert play["play"]["seq"] == 2 and play["play"]["kind"] == "run"
        assert ws.receive_json() == {"type": "session_ended", "session": sid}

    assert live_client.get(f"/api/sessions/{sid}").json()["ended"] is True


def test_speed_change_is_broadcast(live_client: TestClient, clock: Clock) -> None:
    sid = live_client.post("/api/sessions", json={"game": "ref123"}).json()["id"]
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
