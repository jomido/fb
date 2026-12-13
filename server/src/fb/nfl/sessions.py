"""Live sessions: a selected game played out at broadcast pace, on demand.

The server owns each game: it runs whether or not anyone watches, and clients
joining or leaving never change it. A client only ever receives plays whose
time has come; late joiners get every play so far, then the rest live.
Session state is data; the runner and the publisher are the shell, with
clock, sleep and save injected so tests run in fake time (durable.py saves).
"""

import asyncio
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field

from fastapi import WebSocket

from fb.hub import encode
from fb.messages import PlayEvent, ServerMessage, SessionEnded, SessionJoined, SpeedChanged
from fb.nfl import pacing
from fb.nfl.live import GameView
from fb.nfl.wire import SessionOut

Clock = Callable[[], float]
Sleep = Callable[[float], Awaitable[None]]

# Longest the runner sleeps at once, so a speed change takes effect promptly.
TICK = 0.25
# Most sessions kept in memory; the oldest ended ones go first (they stay saved).
KEEP = 64
# Longest the runner goes without saving its position (a crash loses at most this).
SAVE_EVERY = 5.0


@dataclass
class LiveSession:
    id: str
    view: GameView
    offsets: list[float]
    speed: float
    trim: bool
    origin: float  # clock time at which game-second 0 happened, at the current speed
    emitted: int = 0
    ended: bool = False
    subscribers: set[WebSocket] = field(default_factory=set)


@dataclass
class Sessions:
    by_id: dict[str, LiveSession] = field(default_factory=dict)
    tasks: set[asyncio.Task[None]] = field(default_factory=set)


def new_session(sid: str, view: GameView, speed: float, trim: bool, now: float) -> LiveSession:
    return LiveSession(
        id=sid,
        view=view,
        offsets=pacing.offsets(view.wallclocks, trim),
        speed=pacing.clamp_speed(speed),
        trim=trim,
        origin=now,
    )


def restore(
    sid: str,
    view: GameView,
    speed: float,
    trim: bool,
    position: float,
    emitted: int,
    ended: bool,
    now: float,
) -> LiveSession:
    """A saved session, carrying on from `position` game-seconds at `now`."""
    s = new_session(sid, view, speed, trim, now)
    s.origin = now - position / s.speed
    s.emitted = min(emitted, len(s.offsets))
    s.ended = ended
    return s


def session_out(s: LiveSession) -> SessionOut:
    return SessionOut(
        id=s.id,
        game=s.view.game,
        speed=s.speed,
        trim=s.trim,
        plays_total=len(s.view.plays),
        emitted=s.emitted,
        ended=s.ended,
    )


def joined(s: LiveSession) -> SessionJoined:
    return SessionJoined(
        session=session_out(s), roster=s.view.roster, plays=s.view.plays[: s.emitted]
    )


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


def position_of(s: LiveSession, now: float) -> float:
    return pacing.position(s.origin, now, s.speed)


def no_save(_: LiveSession) -> None:
    pass


async def run(
    s: LiveSession,
    clock: Clock,
    sleep: Sleep,
    send: Callable[[LiveSession, ServerMessage], Awaitable[None]] = publish,
    save: Callable[[LiveSession], None] = no_save,
) -> None:
    """Emit each play when its time comes, then end. Saves after each batch of
    plays, at least every SAVE_EVERY seconds, and at the end."""
    total = len(s.offsets)
    saved_at = clock()
    while s.emitted < total:
        before = s.emitted
        upto = pacing.due(s.offsets, s.emitted, position_of(s, clock()))
        for i in range(s.emitted, upto):
            s.emitted = i + 1
            await send(s, PlayEvent(session=s.id, play=s.view.plays[i]))
        if s.emitted >= total:
            break
        if s.emitted > before or clock() - saved_at >= SAVE_EVERY:
            save(s)
            saved_at = clock()
        wait = (s.offsets[s.emitted] - position_of(s, clock())) / s.speed
        await sleep(min(TICK, max(0.0, wait)))
    s.ended = True
    save(s)
    await send(s, SessionEnded(session=s.id))


async def change_speed(s: LiveSession, speed: float, now: float) -> None:
    set_speed(s, speed, now)
    await publish(s, SpeedChanged(session=s.id, speed=s.speed))


def start(
    sessions: Sessions,
    s: LiveSession,
    clock: Clock,
    sleep: Sleep,
    save: Callable[[LiveSession], None] = no_save,
) -> None:
    """Hold the session and, unless it has ended, run it on the current loop."""
    evict(sessions)
    sessions.by_id[s.id] = s
    if s.ended:
        return
    task = asyncio.get_running_loop().create_task(run(s, clock, sleep, save=save))
    sessions.tasks.add(task)
    task.add_done_callback(sessions.tasks.discard)


def leave_all(sessions: Sessions, ws: WebSocket) -> None:
    for s in sessions.by_id.values():
        s.subscribers.discard(ws)
