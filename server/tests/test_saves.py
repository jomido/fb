"""The functional core: no database, no app."""

from datetime import UTC, datetime

import pytest

from fb.models import Save
from fb.saves import to_out, valid_slot, written

T0 = datetime(2026, 1, 1, tzinfo=UTC)
T1 = datetime(2026, 1, 2, tzinfo=UTC)


@pytest.mark.parametrize("slot", ["a", "slot-1", "auto_save", "x" * 64])
def test_valid_slots(slot: str) -> None:
    assert valid_slot(slot)


@pytest.mark.parametrize("slot", ["", " ", "a/b", "x" * 65, "dots.not.ok"])
def test_invalid_slots(slot: str) -> None:
    assert not valid_slot(slot)


def test_written_fresh_row() -> None:
    row = written(None, "one", {"hp": 3}, T0)
    assert (row.id, row.slot, row.payload, row.updated_at) == (None, "one", {"hp": 3}, T0)


def test_written_keeps_identity_and_leaves_existing_untouched() -> None:
    old = Save(id=7, slot="one", payload={"hp": 3}, updated_at=T0)
    new = written(old, "one", {"hp": 1}, T1)
    assert (new.id, new.payload, new.updated_at) == (7, {"hp": 1}, T1)
    assert (old.payload, old.updated_at) == ({"hp": 3}, T0)


def test_to_out() -> None:
    out = to_out(Save(id=1, slot="s", payload={}, updated_at=T0))
    assert out.model_dump() == {"slot": "s", "payload": {}, "updated_at": T0}
