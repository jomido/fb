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
    ClockEvent,
    ClockState,
    DowntimeEvent,
    DowntimeState,
    PlayEvent,
    ServerMessage,
    SessionEnded,
    SessionJoined,
    SnapEvent,
    SpeedChanged,
)
from fb.nfl import pacing
from fb.nfl.complete import length
from fb.nfl.timeline import (
    ClockMoment,
    DowntimeMoment,
    Moment,
    PlayMoment,
    SnapMoment,
    Timeline,
)
from fb.nfl.wire import DownOut, SessionOut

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
    ats: list[float]  # each moment's time in this session (shortened, or as built)
    snaps: dict[int, float]  # a snap moment's snap, by moment index, in session time
    speed: float
    trim: bool  # down time shortened (pacing.shorten)
    origin: float  # real time at which game-second 0 happened, at the current speed
    emitted: int = 0  # moments sent
    ended: bool = False
    subscribers: set[WebSocket] = field(default_factory=set)


@dataclass
class Sessions:
    by_id: dict[str, LiveSession] = field(default_factory=dict)
    tasks: set[asyncio.Task[None]] = field(default_factory=set)


def _periods(timeline: Timeline, speed: float) -> list[tuple[float, float, float]]:
    """Each period of down time with the most it keeps, in game seconds: its
    kind's real-second max at this speed."""
    return [(d.start, d.end, pacing.DOWNTIME_MAX[d.key] * speed) for d in timeline.downtime]


def session_clock(timeline: Timeline, trim: bool, speed: float) -> Callable[[float], float]:
    """Game seconds to this session's seconds: the same, or with down time shortened."""
    if not trim:
        return lambda t: t
    return pacing.shorten(_periods(timeline, speed))


def game_clock(timeline: Timeline, trim: bool, speed: float) -> Callable[[float], float]:
    """This session's seconds back to game seconds (`session_clock` undone)."""
    if not trim:
        return lambda t: t
    return pacing.lengthen(_periods(timeline, speed))


def session_times(timeline: Timeline, trim: bool, speed: float = 1.0) -> list[float]:
    cut = session_clock(timeline, trim, speed)
    return [cut(m.at) for m in timeline.moments]


def snap_times(timeline: Timeline, trim: bool, speed: float = 1.0) -> dict[int, float]:
    cut = session_clock(timeline, trim, speed)
    return {i: cut(m.snap) for i, m in enumerate(timeline.moments) if isinstance(m, SnapMoment)}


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
    speed = pacing.clamp_speed(speed)
    s = LiveSession(
        id=sid,
        built_id=built_id,
        timeline=timeline,
        ats=session_times(timeline, trim, speed),
        snaps=snap_times(timeline, trim, speed),
        speed=speed,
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
    """Everything so far: the plays, the clock as it reads now, any down time under way."""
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
    downtime: DowntimeState | None = None
    for m in moments:
        if isinstance(m, DowntimeMoment):
            downtime = DowntimeState(key=m.key, side=m.side) if m.started else None
    # The latest down sent, landed or not: the field holds its end until the next snap.
    snapped = [(i, m) for i, m in enumerate(moments) if isinstance(m, SnapMoment)]
    down = drawn = None
    if snapped:
        i, m = snapped[-1]
        down = down_of(s, m, s.snaps[i] - position_of(s, now))
    # And, when that one is not drawn, the last that was: the field marks it on that.
    called = [(i, m) for i, m in snapped if m.call is not None]
    if down is not None and down.call is None and called:
        i, m = called[-1]
        drawn = down_of(s, m, s.snaps[i] - position_of(s, now))
    return SessionJoined(
        session=session_out(s),
        roster=s.timeline.roster,
        plays=plays,
        clock=clock,
        downtime=downtime,
        down=down,
        drawn=drawn,
    )


def down_of(s: LiveSession, m: SnapMoment, lead: float) -> DownOut:
    """A down as a client draws it: its `offense` is the call's, so on a kickoff (drawn
    from the kicking side) the team the record's possession is not."""
    play = s.timeline.plays[m.play]
    offense = play.possession
    if m.call is not None and m.call.concept == "kickoff" and offense is not None:
        offense = "away" if offense == "home" else "home"
    whistle = length(m.call) if m.call is not None else None
    return DownOut(
        seq=play.seq, qtr=play.qtr, offense=offense, call=m.call, lead=lead, live=m.live,
        whistle=whistle,
    )  # fmt: skip


def message(s: LiveSession, i: int) -> ServerMessage:
    m: Moment = s.timeline.moments[i]
    match m:
        case PlayMoment():
            return PlayEvent(session=s.id, play=s.timeline.plays[m.play])
        case SnapMoment():
            return SnapEvent(session=s.id, down=down_of(s, m, s.snaps[i] - s.ats[i]))
        case ClockMoment():
            return ClockEvent(session=s.id, qtr=m.qtr, clock=m.clock, running=m.running)
        case DowntimeMoment():
            return DowntimeEvent(session=s.id, key=m.key, side=m.side, started=m.started)


def set_speed(s: LiveSession, speed: float, now: float) -> None:
    """A new pace from now, the game where it was. Shortened down time keeps
    its real seconds, so the session is remapped at the new speed and the
    origin moved to the same game second on it."""
    new = pacing.clamp_speed(speed)
    game = game_clock(s.timeline, s.trim, s.speed)(position_of(s, now))
    s.ats = session_times(s.timeline, s.trim, new)
    s.snaps = snap_times(s.timeline, s.trim, new)
    s.origin = now - session_clock(s.timeline, s.trim, new)(game) / new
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
            await send(s, message(s, i))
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
