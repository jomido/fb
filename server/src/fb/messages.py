"""WebSocket wire messages. Data only; `type` is the discriminator on both sides.

These are added to the OpenAPI document (see app.py), so the frontend's
generated schema carries them alongside the REST shapes.
"""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from fb.nfl.wire import PlayerOut, PlayOut, SessionOut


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


class SessionJoined(BaseModel):
    """Sent on join: the session, its roster, and every play so far (never one ahead)."""

    type: Literal["session"] = "session"
    session: SessionOut
    roster: list[PlayerOut]
    plays: list[PlayOut]


class PlayEvent(BaseModel):
    type: Literal["play"] = "play"
    session: str
    play: PlayOut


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
    | SpeedChanged
    | SessionEnded
    | ErrorMessage,
    Field(discriminator="type"),
]
ClientMessage = Annotated[Ping | Join | Leave, Field(discriminator="type")]
