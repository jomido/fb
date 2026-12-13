"""The server owns live sessions: they survive restarts, and watchers change nothing."""

import asyncio
import time
from collections.abc import Generator
from contextlib import contextmanager
from datetime import UTC, datetime

from fastapi.testclient import TestClient
from sqlalchemy import Engine
from sqlmodel import Session

from fb.app import create_app
from fb.config import Settings
from fb.nfl import ingest
from fb.nfl.models import SessionRecord
from tests.nfl.fixtures import pbp_rows, roster_rows, schedule_row

# The fixture game: plays at game-seconds 0, 0 and 46.483.


class Clock:
    def __init__(self, at: float) -> None:
        self.now = at

    def __call__(self) -> float:
        return self.now


async def tiny_sleep(_: float) -> None:
    await asyncio.sleep(0.002)


def selected(engine: Engine) -> None:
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


@contextmanager
def server(engine: Engine, clock: Clock) -> Generator[TestClient]:
    """One server lifetime: start (resume), serve, shut down (save)."""
    app = create_app(
        Settings(database_url="sqlite://"), engine=engine, monotonic=clock, sleep=tiny_sleep
    )
    with TestClient(app) as c:
        yield c


def wait_for(client: TestClient, sid: str, emitted: int, ended: bool) -> dict:
    for _ in range(500):
        out = client.get(f"/api/sessions/{sid}").json()
        if out["emitted"] == emitted and out["ended"] == ended:
            return out
        time.sleep(0.002)
    raise AssertionError(f"session never reached {emitted=} {ended=}: {out}")


def test_a_restart_resumes_where_the_game_left_off(engine: Engine) -> None:
    selected(engine)
    first = Clock(0.0)
    with server(engine, first) as c:
        sid = c.post("/api/sessions", json={"game": "ref123", "speed": 2}).json()["id"]
        first.now = 10.0  # game-second 20 at 2x: plays 0 and 1 out, play 2 (46.5) not yet
        wait_for(c, sid, emitted=2, ended=False)
    with Session(engine) as db:
        record = db.get(SessionRecord, sid)
        assert record is not None
        assert (record.position, record.emitted, record.ended, record.speed) == (
            20.0,
            2,
            False,
            2.0,
        )

    second = Clock(5000.0)  # a long outage: none of it is played through
    with server(engine, second) as c:
        out = wait_for(c, sid, emitted=2, ended=False)
        assert out["speed"] == 2.0
        second.now = 5013.0  # 26 game-seconds at 2x: still short of 46.483
        time.sleep(0.05)
        assert c.get(f"/api/sessions/{sid}").json()["emitted"] == 2
        second.now = 5014.0  # 28 game-seconds: past it
        wait_for(c, sid, emitted=3, ended=True)


def test_an_ended_session_can_still_be_joined_after_a_restart(engine: Engine) -> None:
    selected(engine)
    clock = Clock(0.0)
    with server(engine, clock) as c:
        sid = c.post("/api/sessions", json={"game": "ref123", "speed": 64}).json()["id"]
        clock.now = 10.0
        wait_for(c, sid, emitted=3, ended=True)
    with server(engine, Clock(0.0)) as c, c.websocket_connect("/api/ws") as ws:
        ws.receive_json()
        ws.send_json({"type": "join", "session": sid})
        joined = ws.receive_json()
        assert joined["type"] == "session"
        assert joined["session"]["ended"] is True
        assert [p["seq"] for p in joined["plays"]] == [0, 1, 2]


def test_watchers_coming_and_going_change_nothing(engine: Engine) -> None:
    selected(engine)
    clock = Clock(0.0)
    with server(engine, clock) as c:
        sid = c.post("/api/sessions", json={"game": "ref123"}).json()["id"]
        for _ in range(3):
            with c.websocket_connect("/api/ws") as ws:
                ws.receive_json()
                ws.send_json({"type": "join", "session": sid})
                assert ws.receive_json()["session"]["emitted"] == 2
                ws.send_json({"type": "leave", "session": sid})
        clock.now = 47.0  # with nobody watching, the game still plays on
        wait_for(c, sid, emitted=3, ended=True)


def test_unknown_session(engine: Engine) -> None:
    with server(engine, Clock(0.0)) as c:
        assert c.get("/api/sessions/nope").status_code == 404
