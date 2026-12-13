"""The server's hold on live sessions: create, find, save, resume, stop.

Sessions live in memory while they run and in `SessionRecord` always. On start
the server resumes every unfinished session where it was saved; on shutdown it
saves each one's exact position. Clients only ever watch: nothing here depends
on who is connected.
"""

import asyncio
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime

from sqlalchemy import Engine
from sqlmodel import Session, select

from fb.nfl import reads, sessions
from fb.nfl.models import SessionRecord
from fb.nfl.sessions import LiveSession


@dataclass
class Live:
    engine: Engine
    clock: sessions.Clock  # monotonic: paces the runners
    sleep: sessions.Sleep
    now: Callable[[], datetime]  # wall time: record stamps
    held: sessions.Sessions = field(default_factory=sessions.Sessions)


def save(live: Live, s: LiveSession) -> None:
    stamp = live.now()
    with Session(live.engine) as db:
        record = db.get(SessionRecord, s.id) or SessionRecord(
            id=s.id,
            game_ref=s.view.game.ref,
            speed=s.speed,
            trim=s.trim,
            position=0.0,
            emitted=0,
            created_at=stamp,
            updated_at=stamp,
        )
        record.speed = s.speed
        record.position = sessions.position_of(s, live.clock())
        record.emitted = s.emitted
        record.ended = s.ended
        record.updated_at = stamp
        db.add(record)
        db.commit()


def _run(live: Live, s: LiveSession) -> None:
    sessions.start(live.held, s, live.clock, live.sleep, save=lambda x: save(live, x))


def create(live: Live, ref: str, speed: float, trim: bool, sid: str) -> LiveSession | None:
    """Start a session on a selected game, or None if there is no such game."""
    with Session(live.engine) as db:
        view = reads.game_view(db, ref)
    if view is None:
        return None
    s = sessions.new_session(sid, view, speed, trim, live.clock())
    save(live, s)
    _run(live, s)
    return s


def _restore(live: Live, record: SessionRecord) -> LiveSession | None:
    with Session(live.engine) as db:
        view = reads.game_view(db, record.game_ref)
    if view is None:  # the game was deselected or its plays dropped
        return None
    return sessions.restore(
        record.id,
        view,
        record.speed,
        record.trim,
        record.position,
        record.emitted,
        record.ended,
        live.clock(),
    )


def find(live: Live, sid: str) -> LiveSession | None:
    """A session from memory, else from its record (ended ones, after a restart)."""
    if sid in live.held.by_id:
        return live.held.by_id[sid]
    with Session(live.engine) as db:
        record = db.get(SessionRecord, sid)
    s = _restore(live, record) if record else None
    if s is not None:
        _run(live, s)
    return s


def resume_all(live: Live) -> int:
    """Carry on every unfinished session from where it was saved."""
    with Session(live.engine) as db:
        records = db.exec(select(SessionRecord).where(SessionRecord.ended == False)).all()  # noqa: E712
    n = 0
    for record in records:
        s = _restore(live, record)
        if s is not None:
            _run(live, s)
            n += 1
    return n


async def stop_all(live: Live) -> None:
    """Save every running session's exact position, then stop the runners."""
    for s in live.held.by_id.values():
        if not s.ended:
            save(live, s)
    tasks = list(live.held.tasks)
    for task in tasks:
        task.cancel()
    await asyncio.gather(*tasks, return_exceptions=True)


async def change_speed(live: Live, s: LiveSession, speed: float) -> None:
    await sessions.change_speed(s, speed, live.clock())
    save(live, s)
