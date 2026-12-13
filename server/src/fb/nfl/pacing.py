"""When each play happens in a live session. Pure.

A play's offset is its real wall-clock time from the game's first timed play,
so a replay keeps the broadcast's rhythm: huddles, reviews, half-time. Plays
nflverse left untimed (quarter ends, some kicks) slot in just after the play
before. Offsets never run backwards. Then:

- `trim` caps every gap at TRIM_GAP (dead time: half-time, reviews, injuries),
- every gap is capped at MAX_GAP regardless (data glitches),
- `speed` divides everything.

Session time: a session's position is (now - origin) * speed, in game seconds;
`rebase` keeps that position continuous when the speed changes.
"""

from collections.abc import Sequence
from datetime import UTC, datetime
from itertools import pairwise

UNTIMED_GAP = 5.0
TRIM_GAP = 40.0
MAX_GAP = 20 * 60.0
MIN_SPEED = 0.25
MAX_SPEED = 64.0


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def offsets(wallclocks: Sequence[datetime | None], trim: bool = False) -> list[float]:
    """Game-seconds offset of each play from the first, at speed 1."""
    if not wallclocks:
        return []
    known = [_aware(w) for w in wallclocks if w is not None]
    zero = min(known) if known else None
    raw: list[float] = []
    for w in wallclocks:
        prev = raw[-1] if raw else 0.0
        if w is None or zero is None:
            raw.append(prev + UNTIMED_GAP if raw else 0.0)
        else:
            raw.append(max(prev, (_aware(w) - zero).total_seconds()))
    cap = min(TRIM_GAP, MAX_GAP) if trim else MAX_GAP
    out = [0.0]
    for a, b in pairwise(raw):
        out.append(out[-1] + min(b - a, cap))
    return out


def clamp_speed(speed: float) -> float:
    return min(MAX_SPEED, max(MIN_SPEED, speed))


def position(origin: float, now: float, speed: float) -> float:
    """Game seconds elapsed in a session."""
    return max(0.0, (now - origin) * speed)


def rebase(origin: float, now: float, old_speed: float, new_speed: float) -> float:
    """The origin that keeps the current position when the speed changes."""
    return now - position(origin, now, old_speed) / new_speed


def due(offsets: Sequence[float], emitted: int, at: float) -> int:
    """How many plays should have been emitted by game-second `at` (never fewer than `emitted`)."""
    n = emitted
    while n < len(offsets) and offsets[n] <= at:
        n += 1
    return n
