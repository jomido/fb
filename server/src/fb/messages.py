"""WebSocket wire messages. Data only; `type` is the discriminator on both sides.

These are added to the OpenAPI document (see app.py), so the frontend's
generated schema carries them alongside the REST shapes.
"""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from fb.nfl.timeline import DowntimeKind
from fb.nfl.wire import DownOut, PlayerOut, PlayOut, SessionOut, Side


class Hello(BaseModel):
    type: Literal["hello"] = "hello"
    server_time: datetime


class SaveWritten(BaseModel):
    type: Literal["save_written"] = "save_written"
    slot: str
    updated_at: datetime


class Pong(BaseModel):
    type: Literal["pong"] = "pong"
    t: float


class ClockState(BaseModel):
    qtr: int
    clock: float  # seconds left in the quarter
    running: bool


class DowntimeState(BaseModel):
    key: DowntimeKind
    side: Side | None = None


class SessionJoined(BaseModel):
    """The whole game so far, never a moment ahead: sent on every join, so a
    client that fell behind (a reconnect) is simply refreshed in full."""

    type: Literal["session"] = "session"
    session: SessionOut
    roster: list[PlayerOut]
    plays: list[PlayOut]
    clock: ClockState | None = None
    downtime: DowntimeState | None = None  # down time under way
    down: DownOut | None = None  # the latest down sent: under way, or its end held
    drawn: DownOut | None = None  # when `down` has no call, the latest down that has


class ClockEvent(BaseModel):
    """The game clock starting or stopping. Clients count down while it runs."""

    type: Literal["clock"] = "clock"
    session: str
    qtr: int
    clock: float
    running: bool


class DowntimeEvent(BaseModel):
    """Down time starting or ending (timeline.Downtime): `key:start`, `key:end`."""

    type: Literal["downtime"] = "downtime"
    session: str
    key: DowntimeKind
    side: Side | None = None
    started: bool


class PlayEvent(BaseModel):
    type: Literal["play"] = "play"
    session: str
    play: PlayOut


class SnapEvent(BaseModel):
    """A down about to be snapped: the field draws it (DownOut)."""

    type: Literal["snap"] = "snap"
    session: str
    down: DownOut


class SpeedChanged(BaseModel):
    type: Literal["speed"] = "speed"
    session: str
    speed: float


class SessionEnded(BaseModel):
    type: Literal["session_ended"] = "session_ended"
    session: str


class ErrorMessage(BaseModel):
    type: Literal["error"] = "error"
    message: str


class Ping(BaseModel):
    type: Literal["ping"] = "ping"
    t: float


class Join(BaseModel):
    type: Literal["join"] = "join"
    session: str


class Leave(BaseModel):
    type: Literal["leave"] = "leave"
    session: str


ServerMessage = Annotated[
    Hello
    | SaveWritten
    | Pong
    | SessionJoined
    | PlayEvent
    | SnapEvent
    | ClockEvent
    | DowntimeEvent
    | SpeedChanged
    | SessionEnded
    | ErrorMessage,
    Field(discriminator="type"),
]
ClientMessage = Annotated[Ping | Join | Leave, Field(discriminator="type")]
