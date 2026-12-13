from datetime import UTC, datetime, timedelta

from fb.nfl.pacing import (
    MAX_GAP,
    MAX_SPEED,
    MIN_SPEED,
    TRIM_GAP,
    UNTIMED_GAP,
    clamp_speed,
    due,
    offsets,
    position,
    rebase,
)

T0 = datetime(2025, 9, 7, 17, 0, tzinfo=UTC)


def at(seconds: float) -> datetime:
    return T0 + timedelta(seconds=seconds)


def test_real_gaps_are_kept() -> None:
    assert offsets([at(0), at(40), at(85)]) == [0, 40, 85]


def test_untimed_plays_slot_in_after_the_previous() -> None:
    assert offsets([None, at(0), None, at(60)]) == [0, 0, UNTIMED_GAP, 60]


def test_offsets_never_run_backwards() -> None:
    assert offsets([at(0), at(30), at(20), at(50)]) == [0, 30, 30, 50]


def test_trim_caps_dead_time_and_everything_caps_glitches() -> None:
    halftime = [at(0), at(30), at(30 + 15 * 60), at(30 + 15 * 60 + 35)]
    assert offsets(halftime, trim=True) == [0, 30, 30 + TRIM_GAP, 30 + TRIM_GAP + 35]
    assert offsets([at(0), at(3 * 3600)])[1] == MAX_GAP


def test_naive_wallclocks_are_utc() -> None:
    assert offsets([T0, at(10).replace(tzinfo=None)]) == [0, 10]


def test_empty_and_untimed() -> None:
    assert offsets([]) == []
    assert offsets([None, None]) == [0, UNTIMED_GAP]


def test_speed_and_position() -> None:
    assert clamp_speed(0) == MIN_SPEED and clamp_speed(1000) == MAX_SPEED
    assert position(10.0, 20.0, 2.0) == 20.0
    assert position(10.0, 5.0, 1.0) == 0.0


def test_rebase_keeps_position_across_a_speed_change() -> None:
    origin, now = 100.0, 130.0
    before = position(origin, now, 1.0)
    new_origin = rebase(origin, now, 1.0, 4.0)
    assert position(new_origin, now, 4.0) == before
    assert position(new_origin, now + 1, 4.0) == before + 4


def test_due() -> None:
    offs = [0.0, 0.0, 40.0, 80.0]
    assert due(offs, 0, 0.0) == 2
    assert due(offs, 2, 39.9) == 2
    assert due(offs, 2, 80.0) == 4
    assert due(offs, 3, 0.0) == 3  # never goes back
