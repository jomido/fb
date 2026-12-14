"""Session time. Pure.

A session's position, in seconds of the built game's timeline, is
(now - origin) * speed, from real wall-clock time alone: the server can stop
and start and the game is wherever it would have been. A speed change moves
the origin (`rebase`) so the position holds.

A shortened session (the default; `trim`) plays each period of down time
(timeline.Downtime) for at most its kind's DOWNTIME_MAX seconds (`shorten`).
The cut comes out of its middle: it keeps its start, for whatever is shown,
and its last BEFORE_SNAP seconds, so the next down is seen set. The clock
never runs in down time, so shortened or not it reads true at every play.
"""

from collections.abc import Callable, Mapping, Sequence
from typing import get_args

from fb.nfl.timeline import DowntimeKind

# The most each kind of down time lasts in a shortened session, seconds.
DOWNTIME_MAX: Mapping[DowntimeKind, float] = {k: 10.0 for k in get_args(DowntimeKind)}
# Kept at the end of a shortened period: a down is sent build.SNAP_LEAD before its snap.
BEFORE_SNAP = 1.0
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


def shorten(
    periods: Sequence[tuple[float, float, float]], before: float = BEFORE_SNAP
) -> Callable[[float], float]:
    """Game seconds to session seconds with each period (start, end, most) longer
    than its `most` cut to it, out of its middle: kept are its first `most -
    before` seconds and its last `before`. Monotone: times inside a cut land
    on its edge."""
    cuts = sorted(
        (s + max(0.0, most - before), e - min(before, most))
        for s, e, most in periods
        if e - s > most
    )

    def f(t: float) -> float:
        gone = 0.0
        for a, b in cuts:
            if t <= a:
                break
            gone += min(t, b) - a
        return t - gone

    return f
