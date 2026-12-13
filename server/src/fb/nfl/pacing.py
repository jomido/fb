"""Session time. Pure.

A session's position, in seconds of the built game's timeline, is
(now - origin) * speed, from real wall-clock time alone: the server can stop
and start and the game is wherever it would have been. A speed change moves
the origin (`rebase`) so the position holds.

Dead-time trim cuts every clock stoppage longer than TRIM_GAP down to it
(build.trim_map): half-time, reviews, TV breaks. The clock never runs during
a cut, so trimmed or not, it ticks at one second per second of speed.
"""

from collections.abc import Sequence

TRIM_GAP = 40.0
MIN_SPEED = 0.25
MAX_SPEED = 64.0


def clamp_speed(speed: float) -> float:
    return min(MAX_SPEED, max(MIN_SPEED, speed))


def position(origin: float, now: float, speed: float) -> float:
    """Game seconds elapsed in a session."""
    return max(0.0, (now - origin) * speed)


def rebase(origin: float, now: float, old_speed: float, new_speed: float) -> float:
    """The origin that keeps the current position when the speed changes."""
    return now - position(origin, now, old_speed) / new_speed


def due(ats: Sequence[float], emitted: int, at: float) -> int:
    """How many moments are due by `at` (never fewer than `emitted`)."""
    n = emitted
    while n < len(ats) and ats[n] <= at:
        n += 1
    return n
