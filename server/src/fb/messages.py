"""WebSocket wire messages. Data only; `type` is the discriminator on both sides.

These are added to the OpenAPI document (see app.py), so the frontend's
generated schema carries them alongside the REST shapes.
"""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field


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


class Ping(BaseModel):
    type: Literal["ping"] = "ping"
    t: float


ServerMessage = Annotated[Hello | SaveWritten | Pong, Field(discriminator="type")]
ClientMessage = Annotated[Ping, Field(discriminator="type")]
