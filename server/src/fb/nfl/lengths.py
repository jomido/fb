"""How long the ball is live, by what kind of down it is: a true fill for a down the record
does not time. Pure.

The play's length (snap to whistle) is timed only from 2022 (`end_clock_time`), and even
then not on every down. A down without one takes the median of timed downs like it: by its
kind (a run, a completion, an incompletion, a sack, a punt...) and how far its end is from
the line (`BUCKETS`), else by its kind, else all downs. `LENGTHS` is measured over
`SEASONS` and kept in `lengths.json` (`fb lengths` rewrites it).
"""

import json
import statistics
from collections.abc import Iterable
from pathlib import Path
from typing import Any

from fb.nfl.down import PartialDown

SEASONS = (2022, 2023, 2024, 2025)
FILE = Path(__file__).with_name("lengths.json")
# Yards from the line to where the down ends: [from, to).
BUCKETS = ((-99, 0), (0, 5), (5, 10), (10, 20), (20, 40), (40, 199))
KICKS = ("punt", "kickoff", "field goal", "extra point")
ENDS = ("tackle", "outOfBounds", "touchdown", "sack", "kneel")
SAMPLE = 20  # timed downs at least for a median of its own (fewer: the next one up)


def kind(p: PartialDown) -> str:
    """What sort of down it is, for its length: a kick, a kneel or spike, a dropback by
    how it went, or a run; `+chain` when it went on after its first hit."""
    kinds = [b.kind for b in p.beats]
    if p.concept in (*KICKS, "kneel", "spike"):
        out = p.concept or ""
    elif "sack" in kinds:
        out = "sack"
    elif "interception" in kinds:
        out = "interception"
    elif "incomplete" in kinds:
        out = "incomplete"
    elif "catch" in kinds:
        out = "catch"
    elif "scramble" in kinds:
        out = "scramble"
    else:
        out = "run"
    return f"{out}+chain" if p.chain else out


def bucket(p: PartialDown) -> str | None:
    """How far from the line the down ends, as `BUCKETS` has it; None when it has no spot."""
    end = next(
        (b for b in reversed(p.beats) if b.kind in ENDS and b.at and b.at.x is not None), None
    )
    if end is None or end.at is None or end.at.x is None:
        return None
    x = end.at.x
    return next((f"{lo}..{hi}" for lo, hi in BUCKETS if lo <= x < hi), None)


def measure(downs: Iterable[PartialDown]) -> dict[str, Any]:
    """The medians (to a tenth of a second) of timed downs, by kind and bucket, by kind, and
    over all; each from SAMPLE downs at least."""
    by: dict[str, list[float]] = {}
    kinds: dict[str, list[float]] = {}
    every: list[float] = []
    for p in downs:
        if p.length is None:
            continue
        k, b = kind(p), bucket(p)
        kinds.setdefault(k, []).append(p.length)
        if b is not None:
            by.setdefault(f"{k}|{b}", []).append(p.length)
        every.append(p.length)

    def median(xs: list[float]) -> float:
        return round(statistics.median(xs), 1)

    return {
        "by": {k: median(v) for k, v in sorted(by.items()) if len(v) >= SAMPLE},
        "kind": {k: median(v) for k, v in sorted(kinds.items()) if len(v) >= SAMPLE},
        "all": median(every) if every else 4.7,
    }


LENGTHS: dict[str, Any] = json.loads(FILE.read_text()) if FILE.exists() else {}


def length_of(p: PartialDown, table: dict[str, Any] | None = None) -> float:
    """The down's live length like timed downs of its sort (a true fill)."""
    t = LENGTHS if table is None else table
    k, b = kind(p), bucket(p)
    by, kinds = t.get("by", {}), t.get("kind", {})
    if b is not None and f"{k}|{b}" in by:
        return float(by[f"{k}|{b}"])
    if k in kinds:
        return float(kinds[k])
    return float(t.get("all", 4.7))


def overall(table: dict[str, Any] | None = None) -> float:
    """The median length over all timed downs: for a snap with no down to go by."""
    return float((LENGTHS if table is None else table).get("all", 4.7))
