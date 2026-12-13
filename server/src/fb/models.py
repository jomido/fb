"""Tables and wire shapes. Data only: no behaviour lives on these classes.

`Save` is the scaffold's example table: one JSON payload per named slot.
Replace or extend it as the game's real data arrives.
"""

from datetime import datetime
from typing import Any

from sqlmodel import JSON, Column, Field, SQLModel


class Save(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    slot: str = Field(index=True, unique=True, max_length=64)
    payload: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    updated_at: datetime


class SaveIn(SQLModel):
    payload: dict[str, Any]


class SaveOut(SQLModel):
    slot: str
    payload: dict[str, Any]
    updated_at: datetime


class Health(SQLModel):
    ok: bool
