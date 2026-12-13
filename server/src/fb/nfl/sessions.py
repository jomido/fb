"""Live sessions: a built game played out at broadcast pace, on demand.

The server owns each game: it runs whether or not anyone watches, and clients
joining or leaving never change it. Where a session is depends only on real
time (pacing.position), so after a restart it is wherever it would have been.
A client only ever receives moments whose time has come; every join gets the
whole game so far. Session state is data; the runner and the publisher are
the shell, with clock and sleep injected so tests run in fake time.
"""

import asyncio
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field

from fastapi import WebSocket

from fb.hub import encode
from fb.messages import (
    BreakEvent,
    BreakState,
    ClockEvent,
    ClockState,
    PlayEvent,
    ServerMessage,
    SessionEnded,
    SessionJoined,
    SpeedChanged,
)
from fb.nfl import pacing
from fb.nfl.build import trim_map
from fb.nfl.timeline import BreakMoment, ClockMoment, Moment, PlayMoment, Timeline
from fb.nfl.wire import SessionOut

Clock = Callable[[], float]  # real time, in seconds (epoch)
Sleep = Callable[[float], Awaitable[None]]

# Longest the runner sleeps at once, so a speed change takes effect promptly.
TICK = 0.25
# Most sessions kept in memory; the oldest ended ones go first (they stay saved).
KEEP = 64


@dataclass
class LiveSession:
    id: str
    built_id: int
    timeline: Timeline
    ats: list[float]  # each moment's time in this session (trimmed, or as built)
    speed: float
    trim: bool
    origin: float  # real time at which game-second 0 happened, at the current speed
    emitted: int = 0  # moments sent
    ended: bool = False
    subscribers: set[WebSocket] = field(default_factory=set)


@dataclass
class Sessions:
    by_id: dict[str, LiveSession] = field(default_factory=dict)
    tasks: set[asyncio.Task[None]] = field(default_factory=set)


def session_times(timeline: Timeline, trim: bool) -> list[float]:
    if not trim:
        return [m.at for m in timeline.moments]
    cut = trim_map([(s.start, s.end) for s in timeline.stops], pacing.TRIM_GAP)
    return [cut(m.at) for m in timeline.moments]


def new_session(
    sid: str,
    built_id: int,
    timeline: Timeline,
    speed: float,
    trim: bool,
    origin: float,
    now: float,
) -> LiveSession:
    """A session that started (game-second 0) at `origin`, caught up to `now`
    without sending anything: nobody can have been watching what it skipped."""
    s = LiveSession(
        id=sid,
        built_id=built_id,
        timeline=timeline,
        ats=session_times(timeline, trim),
        speed=pacing.clamp_speed(speed),
        trim=trim,
        origin=origin,
    )
    s.emitted = pacing.due(s.ats, 0, position_of(s, now))
    s.ended = s.emitted >= len(s.ats)
    return s


def position_of(s: LiveSession, now: float) -> float:
    return pacing.position(s.origin, now, s.speed)


def ends_at(s: LiveSession) -> float:
    """Real time of the last moment, at the current speed."""
    return s.origin + (s.ats[-1] if s.ats else 0.0) / s.speed


def sent(s: LiveSession) -> list[Moment]:
    return s.timeline.moments[: s.emitted]


def session_out(s: LiveSession) -> SessionOut:
    return SessionOut(
        id=s.id,
        game=s.timeline.game,
        speed=s.speed,
        trim=s.trim,
        plays_total=len(s.timeline.plays),
        emitted=sum(1 for m in sent(s) if isinstance(m, PlayMoment)),
        ended=s.ended,
    )


def joined(s: LiveSession, now: float) -> SessionJoined:
    """Everything so far: the plays, the clock as it reads now, any break under way."""
    moments = sent(s)
    plays = [s.timeline.plays[m.play] for m in moments if isinstance(m, PlayMoment)]
    clock: ClockState | None = None
    clocks = [(i, m) for i, m in enumerate(moments) if isinstance(m, ClockMoment)]
    if clocks:
        i, m = clocks[-1]
        value = m.clock
        if m.running:
            value = max(0.0, m.clock - (position_of(s, now) - s.ats[i]))
        clock = ClockState(qtr=m.qtr, clock=value, running=m.running)
    brk: BreakState | None = None
    for m in moments:
        if isinstance(m, BreakMoment):
            brk = BreakState(kind=m.brk, side=m.side) if m.started else None
    return SessionJoined(
        session=session_out(s), roster=s.timeline.roster, plays=plays, clock=clock, brk=brk
    )


def message(s: LiveSession, m: Moment) -> ServerMessage:
    match m:
        case PlayMoment():
            return PlayEvent(session=s.id, play=s.timeline.plays[m.play])
        case ClockMoment():
            return ClockEvent(session=s.id, qtr=m.qtr, clock=m.clock, running=m.running)
        case BreakMoment():
            return BreakEvent(session=s.id, kind=m.brk, side=m.side, started=m.started)


def set_speed(s: LiveSession, speed: float, now: float) -> None:
    new = pacing.clamp_speed(speed)
    s.origin = pacing.rebase(s.origin, now, s.speed, new)
    s.speed = new


def evict(sessions: Sessions) -> None:
    """Drop the oldest ended sessions beyond KEEP (dicts keep insertion order)."""
    for sid in [sid for sid, s in sessions.by_id.items() if s.ended][
        : max(0, len(sessions.by_id) - KEEP)
    ]:
        del sessions.by_id[sid]


async def publish(s: LiveSession, message: ServerMessage) -> None:
    text = encode(message)
    for ws in list(s.subscribers):
        try:
            await ws.send_text(text)
        except Exception:
            s.subscribers.discard(ws)


async def run(
    s: LiveSession,
    clock: Clock,
    sleep: Sleep,
    send: Callable[[LiveSession, ServerMessage], Awaitable[None]] = publish,
) -> None:
    """Send each moment when its time comes, then end."""
    total = len(s.ats)
    while s.emitted < total:
        upto = pacing.due(s.ats, s.emitted, position_of(s, clock()))
        for i in range(s.emitted, upto):
            s.emitted = i + 1
            await send(s, message(s, s.timeline.moments[i]))
        if s.emitted >= total:
            break
        wait = (s.ats[s.emitted] - position_of(s, clock())) / s.speed
        await sleep(min(TICK, max(0.0, wait)))
    s.ended = True
    await send(s, SessionEnded(session=s.id))


async def change_speed(s: LiveSession, speed: float, now: float) -> None:
    set_speed(s, speed, now)
    await publish(s, SpeedChanged(session=s.id, speed=s.speed))


def start(sessions: Sessions, s: LiveSession, clock: Clock, sleep: Sleep) -> None:
    """Hold the session and, unless it has ended, run it on the current loop."""
    evict(sessions)
    sessions.by_id[s.id] = s
    if s.ended:
        return
    task = asyncio.get_running_loop().create_task(run(s, clock, sleep))
    sessions.tasks.add(task)
    task.add_done_callback(sessions.tasks.discard)


def leave_all(sessions: Sessions, ws: WebSocket) -> None:
    for s in sessions.by_id.values():
        s.subscribers.discard(ws)
