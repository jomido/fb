"""Live sessions: a selected game played out at broadcast pace, on demand.

The server holds the whole game; a client only ever receives plays whose time
has come. Anyone with the session id can join; late joiners get every play so
far, then the rest live. Session state is data; the runner and the publisher
are the shell, with clock and sleep injected so tests run in fake time.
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
# Most sessions kept; the oldest ended ones go first.
KEEP = 64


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


async def run(
    s: LiveSession,
    clock: Clock,
    sleep: Sleep,
    send: Callable[[LiveSession, ServerMessage], Awaitable[None]] = publish,
) -> None:
    """Emit each play when its time comes, then end."""
    total = len(s.offsets)
    while s.emitted < total:
        at = pacing.position(s.origin, clock(), s.speed)
        upto = pacing.due(s.offsets, s.emitted, at)
        for i in range(s.emitted, upto):
            s.emitted = i + 1
            await send(s, PlayEvent(session=s.id, play=s.view.plays[i]))
        if s.emitted >= total:
            break
        wait = (s.offsets[s.emitted] - pacing.position(s.origin, clock(), s.speed)) / s.speed
        await sleep(min(TICK, max(0.0, wait)))
    s.ended = True
    await send(s, SessionEnded(session=s.id))


async def change_speed(s: LiveSession, speed: float, now: float) -> None:
    set_speed(s, speed, now)
    await publish(s, SpeedChanged(session=s.id, speed=s.speed))


def start(sessions: Sessions, s: LiveSession, clock: Clock, sleep: Sleep) -> None:
    evict(sessions)
    sessions.by_id[s.id] = s
    task = asyncio.get_running_loop().create_task(run(s, clock, sleep))
    sessions.tasks.add(task)
    task.add_done_callback(sessions.tasks.discard)


def leave_all(sessions: Sessions, ws: WebSocket) -> None:
    for s in sessions.by_id.values():
        s.subscribers.discard(ws)
