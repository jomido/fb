"""The calls, as data: what each defensive coverage looks like on the field,
and how well it explains each kind of outcome. Pure.

A coverage (`COVERAGES`) says
  - its shell: how many safeties stand 10 yd or deeper at the snap (`high`:
    two high for cover 2, 4 and 6, one for cover 1 and 3, none for cover 0)
    and how far off the corners line up;
  - who plays deep, and where (`deep`): each a role (the strong or weak
    corner, the free or strong safety, the nickel), a depth, and a place
    across the field (yards from its middle, toward the strong or weak side);
    the rest of the coverage plays man or an underneath zone (`man`);
  - how many rush (`rush`): cover 0 sends everyone not on a man, prevent
    three; else the team's habit, kept inside the range;
  - its fit (`FIT`): how much likelier the coverage makes each outcome than
    the average call does. A fill weighs the team's habit (a charted label
    with no shell counted as its alias) by the fit with the record's outcome
    (`choose`): a long touchdown suits a blitz, a deep catch three deep, an
    incompletion tight man. A charted coverage is a fact and is kept, however
    it fits.

The shells are football's usual numbers; complete.py places the men.
"""

import random
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Literal

from fb.nfl.call import PartialCall

Role = Literal["CB strong", "CB weak", "FS", "SS", "NB"]
Side = Literal["strong", "weak", "middle"]


@dataclass(frozen=True)
class Deep:
    """A deep zone: who, how deep (yards past the line), and where across the field
    (yards from its middle, toward `side`)."""

    role: Role
    depth: float
    side: Side
    across: float


@dataclass(frozen=True)
class Coverage:
    man: bool  # the underneath men play man (else zone)
    high: int  # safeties 10 yd or deeper at the snap
    corners: float  # how far off the corners line up, yards
    deep: tuple[Deep, ...]
    rush: tuple[int, int] | None = None  # rushers allowed; None: the habit's, as is


_HALVES = (Deep("FS", 16.0, "weak", 12.0), Deep("SS", 16.0, "strong", 12.0))
_THIRDS = (
    Deep("CB weak", 15.0, "weak", 17.0),
    Deep("FS", 17.0, "middle", 0.0),
    Deep("CB strong", 15.0, "strong", 17.0),
)

COVERAGES: dict[str, Coverage] = {
    "cover 0": Coverage(man=True, high=0, corners=5.0, deep=(), rush=(6, 8)),
    "cover 1": Coverage(
        man=True, high=1, corners=5.0, deep=(Deep("FS", 17.0, "middle", 0.0),), rush=(4, 6)
    ),
    "2 man": Coverage(man=True, high=2, corners=5.0, deep=_HALVES, rush=(3, 5)),
    "cover 2": Coverage(man=False, high=2, corners=4.5, deep=_HALVES, rush=(3, 5)),
    "cover 3": Coverage(man=False, high=1, corners=7.0, deep=_THIRDS, rush=(3, 5)),
    "cover 4": Coverage(
        man=False,
        high=2,
        corners=7.0,
        deep=(
            Deep("CB weak", 14.0, "weak", 18.0),
            Deep("FS", 15.0, "weak", 6.0),
            Deep("SS", 15.0, "strong", 6.0),
            Deep("CB strong", 14.0, "strong", 18.0),
        ),
        rush=(3, 5),
    ),
    # Quarters to the strong side, a half to the weak; the weak corner sits in the flat.
    "cover 6": Coverage(
        man=False,
        high=2,
        corners=6.0,
        deep=(
            Deep("FS", 16.0, "weak", 12.0),
            Deep("SS", 15.0, "strong", 6.0),
            Deep("CB strong", 14.0, "strong", 18.0),
        ),
        rush=(3, 5),
    ),
    # Charted rarely; drawn as a three-deep shell.
    "cover 9": Coverage(man=False, high=1, corners=7.0, deep=_THIRDS, rush=(3, 5)),
    "prevent": Coverage(
        man=False,
        high=2,
        corners=10.0,
        deep=(
            Deep("CB weak", 20.0, "weak", 17.0),
            Deep("FS", 22.0, "weak", 7.0),
            Deep("SS", 22.0, "strong", 7.0),
            Deep("CB strong", 20.0, "strong", 17.0),
        ),
        rush=(3, 4),
    ),
}
# Charted labels with no shell of their own: drawn as the nearest one.
ALIASES = {"combo": "cover 6", "blown": "cover 3"}


def shell(label: str) -> Coverage:
    """The coverage a label is drawn as (cover 3 when nobody knows it)."""
    return COVERAGES.get(ALIASES.get(label, label)) or COVERAGES["cover 3"]


Outcome = Literal[
    "sack",
    "scramble",
    "pick",
    "incomplete",
    "short catch",
    "deep catch",
    "long score",
    "stuffed",
    "run",
    "long run",
    "other",
]

DEEP_CATCH = 15.0  # caught this far downfield, yards
LONG_SCORE = 30.0  # a touchdown from this far
LONG_RUN = 12.0
STUFFED = 1.0  # a run held to this or less

# How much likelier each coverage makes an outcome; absent is 1. The pass
# outcomes are measured: P(coverage | outcome) / P(coverage) over 2023's charted
# passes (21,734), to the nearest 0.05. Charted runs carry no outcome, so the run
# columns and prevent are football's guesses.
FIT: dict[str, dict[Outcome, float]] = {
    "cover 0": {
        "short catch": 0.9, "incomplete": 1.35, "deep catch": 0.5, "sack": 0.9,
        "scramble": 0.6, "pick": 0.7, "long score": 2.1,
        "stuffed": 1.3, "long run": 1.5,
    },
    "cover 1": {
        "short catch": 0.85, "incomplete": 1.2, "sack": 1.05, "pick": 0.85,
        "long score": 1.25, "stuffed": 1.2,
    },
    "2 man": {
        "short catch": 0.9, "incomplete": 1.1, "deep catch": 0.85, "scramble": 1.2,
        "pick": 1.25,
    },
    "cover 2": {
        "short catch": 1.15, "incomplete": 0.8, "sack": 0.9, "pick": 0.9,
        "long score": 0.95, "long run": 1.2,
    },
    "cover 3": {
        "short catch": 1.1, "incomplete": 0.85, "deep catch": 1.2, "sack": 0.9,
        "scramble": 0.95, "pick": 1.25, "long score": 0.75,
    },
    "cover 4": {
        "short catch": 1.1, "incomplete": 0.9, "deep catch": 0.7, "sack": 1.05,
        "scramble": 1.05, "pick": 0.9, "long score": 0.6, "stuffed": 1.1,
    },
    "cover 6": {"incomplete": 0.9, "deep catch": 1.05, "sack": 1.1, "scramble": 1.2, "pick": 1.1},
    "cover 9": {
        "incomplete": 1.0, "deep catch": 1.05, "sack": 1.2, "scramble": 0.85,
        "pick": 1.35, "long score": 0.6,
    },
    "prevent": {"short catch": 1.5, "sack": 0.4, "deep catch": 0.4, "long score": 0.3},
}  # fmt: skip


def outcome(p: PartialCall) -> Outcome:
    """What the record's down came to, as far as a coverage explains it."""
    kinds = {b.kind for b in p.beats}
    end = next((b for b in p.beats if b.kind in ("tackle", "outOfBounds", "touchdown")), None)
    gain = end.at.x if end and end.at and end.at.x is not None else None
    if "sack" in kinds:
        return "sack"
    if "interception" in kinds:
        return "pick"
    if "incomplete" in kinds:
        return "incomplete"
    if "scramble" in kinds:
        return "scramble"
    if "catch" in kinds:
        if end and end.kind == "touchdown" and gain is not None and gain >= LONG_SCORE:
            return "long score"
        throw = next((b for b in p.beats if b.kind == "throw"), None)
        air = throw.at.x if throw and throw.at and throw.at.x is not None else gain
        return "deep catch" if air is not None and air >= DEEP_CATCH else "short catch"
    if end is not None and gain is not None:
        return "long run" if gain >= LONG_RUN else "stuffed" if gain <= STUFFED else "run"
    return "other"


def fit(label: str, result: Outcome) -> float:
    return FIT.get(label, {}).get(result, 1.0)


def choose(rng: random.Random, habit: Mapping[str, float], result: Outcome) -> str | None:
    """A coverage for a down that came to `result`: the habit's mix, each weighed by its fit.
    None when the habit is empty."""
    folded: dict[str, float] = {}
    for v, share in habit.items():
        name = ALIASES.get(v, v)
        if name in COVERAGES:
            folded[name] = folded.get(name, 0.0) + share
    labels = sorted(folded)
    if not labels:
        return None
    weights = [folded[v] * fit(v, result) for v in labels]
    return rng.choices(labels, weights=weights)[0]


def rushers(label: str, habit: int) -> int:
    """How many rush: the habit's number, inside the coverage's range."""
    lo, hi = shell(label).rush or (habit, habit)
    return max(lo, min(hi, habit))
