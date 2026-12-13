"""Functional core for saves: pure functions over plain data, no I/O."""

from datetime import datetime
from typing import Any

from fb.models import Save, SaveOut

SLOT_MAX = 64


def valid_slot(slot: str) -> bool:
    """A slot is a short, non-blank, url-safe name."""
    return 0 < len(slot) <= SLOT_MAX and all(c.isalnum() or c in "-_" for c in slot)


def written(existing: Save | None, slot: str, payload: dict[str, Any], now: datetime) -> Save:
    """The row as it should be after a write: a fresh one, or the existing one updated."""
    return Save(id=existing.id if existing else None, slot=slot, payload=payload, updated_at=now)


def to_out(save: Save) -> SaveOut:
    return SaveOut(slot=save.slot, payload=save.payload, updated_at=save.updated_at)
