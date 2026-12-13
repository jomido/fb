"""The server's hold on live sessions: create, find, resume, stop.

A session is a build, a start time and a speed (SessionRecord); where it is
follows from real time alone. So nothing is saved as it plays: on start the
server resumes every session not yet over, at wherever it now is, and
watchers who reconnect are refreshed in full. Clients only ever watch.
"""

import asyncio
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime

from sqlalchemy import Engine
from sqlmodel import Session, col, select

from fb.nfl import reads, sessions
from fb.nfl.models import SessionRecord
from fb.nfl.sessions import LiveSession


@dataclass
class Live:
    engine: Engine
    now: Callable[[], datetime]  # real time: paces sessions and stamps records
    sleep: sessions.Sleep
    held: sessions.Sessions = field(default_factory=sessions.Sessions)


def clock(live: Live) -> float:
    return live.now().timestamp()


def _stamp(seconds: float) -> datetime:
    return datetime.fromtimestamp(seconds, UTC)


def save(live: Live, s: LiveSession) -> None:
    with Session(live.engine) as db:
        record = db.get(SessionRecord, s.id) or SessionRecord(
            id=s.id,
            built_id=s.built_id,
            speed=s.speed,
            trim=s.trim,
            origin=_stamp(s.origin),
            ends_at=_stamp(sessions.ends_at(s)),
            created_at=live.now(),
        )
        record.speed = s.speed
        record.origin = _stamp(s.origin)
        record.ends_at = _stamp(sessions.ends_at(s))
        db.add(record)
        db.commit()


def _run(live: Live, s: LiveSession) -> None:
    sessions.start(live.held, s, lambda: clock(live), live.sleep)


def create(live: Live, ref: str, speed: float, trim: bool, sid: str) -> LiveSession | None:
    """Start a session on a selected game's newest build, or None if there is none."""
    with Session(live.engine) as db:
        found = reads.current_build(db, ref)
    if found is None:
        return None
    built_id, timeline = found
    now = clock(live)
    s = sessions.new_session(sid, built_id, timeline, speed, trim, origin=now, now=now)
    save(live, s)
    _run(live, s)
    return s


def _restore(live: Live, record: SessionRecord) -> LiveSession | None:
    with Session(live.engine) as db:
        timeline = reads.build_by_id(db, record.built_id)
    if timeline is None:
        return None
    origin = record.origin.replace(tzinfo=record.origin.tzinfo or UTC).timestamp()
    return sessions.new_session(
        record.id, record.built_id, timeline, record.speed, record.trim, origin, clock(live)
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
    """Every session not yet over carries on from wherever real time puts it."""
    with Session(live.engine) as db:
        records = db.exec(
            select(SessionRecord).where(col(SessionRecord.ends_at) > live.now())
        ).all()
    n = 0
    for record in records:
        s = _restore(live, record)
        if s is not None:
            _run(live, s)
            n += 1
    return n


async def stop_all(live: Live) -> None:
    tasks = list(live.held.tasks)
    for task in tasks:
        task.cancel()
    await asyncio.gather(*tasks, return_exceptions=True)


async def change_speed(live: Live, s: LiveSession, speed: float) -> None:
    await sessions.change_speed(s, speed, clock(live))
    save(live, s)
