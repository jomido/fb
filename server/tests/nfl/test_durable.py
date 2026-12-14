"""The server owns live sessions: real time places them, restarts and watchers change nothing."""

import asyncio
import time
from collections.abc import Generator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy import Engine
from sqlmodel import Session

from fb.app import create_app
from fb.config import Settings
from fb.nfl import ingest
from fb.nfl.models import SessionRecord
from tests.nfl.fixtures import GAME, Wall, pbp_rows, roster_rows, schedule_row, timeline

# The fixture game's plays land at game-seconds 0, 6, 45, 86, 153, 206...
PLAYS = len(timeline().plays)
END = timeline().end


async def tiny_sleep(_: float) -> None:
    await asyncio.sleep(0.002)


def selected(engine: Engine) -> None:
    with Session(engine) as s:
        ingest.refresh_catalog(s, [schedule_row()])
        ingest.import_game(
            s, GAME, pbp_rows(), roster_rows(), datetime(2026, 1, 1, tzinfo=UTC),
            make_ref=lambda: "ref123",
        )  # fmt: skip


@contextmanager
def server(engine: Engine, wall: Wall) -> Generator[TestClient]:
    """One server lifetime: start (resume), serve, shut down."""
    app = create_app(Settings(database_url="sqlite://"), engine=engine, now=wall, sleep=tiny_sleep)
    with TestClient(app) as c:
        yield c


def wait_for(client: TestClient, sid: str, emitted: int, ended: bool = False) -> dict:
    out: dict = {}
    for _ in range(500):
        out = client.get(f"/api/sessions/{sid}").json()
        if out["emitted"] == emitted and out["ended"] == ended:
            return out
        time.sleep(0.002)
    raise AssertionError(f"session never reached {emitted=} {ended=}: {out}")


def test_a_restart_plays_through_the_downtime(engine: Engine) -> None:
    selected(engine)
    wall = Wall()
    with server(engine, wall) as c:
        sid = c.post("/api/sessions", json={"game": "ref123", "speed": 2, "trim": False}).json()[
            "id"
        ]
        wall.at = 10.0  # game-second 20 at 2x: the start and the kickoff
        wait_for(c, sid, emitted=2)
    with Session(engine) as db:
        record = db.get(SessionRecord, sid)
        assert record is not None and record.speed == 2.0
        assert record.origin.replace(tzinfo=UTC) == Wall.START
        assert record.ends_at.replace(tzinfo=UTC) == Wall.START + timedelta(seconds=END / 2)

    wall.at = 100.0  # down for 90 s: game-second 200, as if it had never stopped
    with server(engine, wall) as c:
        wait_for(c, sid, emitted=5)
        wall.at = 103.5  # 207: the next kickoff (206) is out
        wait_for(c, sid, emitted=6)


def test_a_speed_change_keeps_the_position_across_a_restart(engine: Engine) -> None:
    selected(engine)
    wall = Wall()
    with server(engine, wall) as c:
        sid = c.post("/api/sessions", json={"game": "ref123", "speed": 2, "trim": False}).json()[
            "id"
        ]
        wall.at = 10.0
        wait_for(c, sid, emitted=2)
        assert c.patch(f"/api/sessions/{sid}", json={"speed": 8}).json()["speed"] == 8
    wall.at = 13.0  # 20 + 3 s at 8x = 44: still short of the run at 45
    with server(engine, wall) as c:
        assert wait_for(c, sid, emitted=2)["speed"] == 8
        wall.at = 13.25  # 46
        wait_for(c, sid, emitted=3)


def test_an_ended_session_can_still_be_joined_after_a_restart(engine: Engine) -> None:
    selected(engine)
    wall = Wall()
    with server(engine, wall) as c:
        sid = c.post("/api/sessions", json={"game": "ref123", "speed": 64, "trim": False}).json()[
            "id"
        ]
        wall.at = END / 64 + 1
        wait_for(c, sid, emitted=PLAYS, ended=True)
    wall.at += 1000
    with server(engine, wall) as c, c.websocket_connect("/api/ws") as ws:
        ws.receive_json()
        ws.send_json({"type": "join", "session": sid})
        joined = ws.receive_json()
        assert joined["type"] == "session" and joined["session"]["ended"] is True
        assert [p["seq"] for p in joined["plays"]] == list(range(PLAYS))
        assert joined["clock"] == {"qtr": 4, "clock": 0.0, "running": False}


def test_watchers_coming_and_going_change_nothing(engine: Engine) -> None:
    selected(engine)
    wall = Wall()
    with server(engine, wall) as c:
        sid = c.post("/api/sessions", json={"game": "ref123", "trim": False}).json()["id"]
        for _ in range(3):
            with c.websocket_connect("/api/ws") as ws:
                ws.receive_json()
                ws.send_json({"type": "join", "session": sid})
                assert ws.receive_json()["session"]["emitted"] == 1
                ws.send_json({"type": "leave", "session": sid})
        wall.at = 7.0  # with nobody watching, the game still plays on
        wait_for(c, sid, emitted=2)


def test_unknown_session(engine: Engine) -> None:
    with server(engine, Wall()) as c:
        assert c.get("/api/sessions/nope").status_code == 404


def test_a_session_on_a_build_in_an_older_shape_is_skipped_not_fatal(engine: Engine) -> None:
    from sqlmodel import select

    from fb.nfl.models import BuiltGame

    selected(engine)
    wall = Wall()
    with server(engine, wall) as c:
        sid = c.post("/api/sessions", json={"game": "ref123"}).json()["id"]
    with Session(engine) as db:  # the build, as an older version wrote it
        row = db.exec(select(BuiltGame)).one()
        old = dict(row.timeline)
        old["moments"] = [*old["moments"], {"kind": "break", "at": 0, "brk": "tv"}]
        row.timeline = old
        db.add(row)
        db.commit()
    with server(engine, wall) as c:  # starts, and says the session is gone
        assert c.get(f"/api/sessions/{sid}").status_code == 404
        assert c.post("/api/sessions", json={"game": "ref123"}).status_code == 404
