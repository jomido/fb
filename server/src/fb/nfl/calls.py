"""The calls, as data: what each defensive coverage, pass pattern and run
concept looks like on the field, how well it explains each kind of outcome,
and the events it makes likely (`LIKELY`, merged by `likely`). Pure.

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

A pass pattern (`PATTERNS`) is the routes the receivers run together, by
side (the target's, or the strong side, and the other) and outside in. Its
routes are the charted ones (`SHAPES`, as the record names them). A fill
takes a pattern that holds the target's charted route where he lines up, else
one that suits how deep the ball went (`pattern`); the target runs his own
route to the catch (`target_path`).

A run concept (`RUNS`): the gaps it hits, whether the backside guard pulls
(power, counter), the back jabs away first (counter) or the passer drops and
hands off late (draw); a run the record names no concept for takes one by its
hole, its situation and its outcome (`run`).

The shells and shapes are football's usual numbers; complete.py places the men.
"""

import random
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Literal

from fb.nfl.call import PartialCall, Point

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


# Each route as the receiver runs it when the ball is not his: points in yards from
# where he lined up, downfield and toward his own sideline (negative: inside).
SHAPES: dict[str, tuple[Point, ...]] = {
    "GO": ((24.0, 0.5),),
    "POST": ((11.0, 0.0), (20.0, -6.0)),
    "CORNER": ((10.0, 0.0), (17.0, 6.0)),
    "IN/DIG": ((12.0, 0.0), (12.0, -9.0)),
    "DEEP OUT": ((12.0, 0.0), (11.5, 7.0)),
    "QUICK OUT": ((5.0, 0.0), (4.5, 5.0)),
    "HITCH/CURL": ((7.0, 0.0), (5.5, -0.5)),
    "SLANT": ((1.5, 0.0), (7.0, -5.0)),
    "SHALLOW CROSS/DRAG": ((2.0, 0.0), (4.0, -14.0)),
    "SCREEN": ((-1.0, 1.5),),
    "SWING": ((-1.0, 3.0), (0.0, 7.0)),
    "WHEEL": ((0.5, 4.0), (4.0, 8.0), (18.0, 8.0)),
    "TEXAS/ANGLE": ((2.0, 3.0), (6.0, -3.0)),
}


@dataclass(frozen=True)
class Pattern:
    """Routes outside in: on the near side (the target's) and the far side. A man past
    the end of a side's list runs its last route."""

    near: tuple[str, ...]
    far: tuple[str, ...]
    deep: bool  # it attacks past 15 yd


PATTERNS: dict[str, Pattern] = {
    "quick": Pattern(("SLANT", "QUICK OUT", "QUICK OUT"), ("HITCH/CURL", "SLANT"), False),
    "stick": Pattern(("GO", "HITCH/CURL", "QUICK OUT"), ("SLANT", "SLANT"), False),
    "smash": Pattern(("HITCH/CURL", "CORNER", "QUICK OUT"), ("HITCH/CURL", "SLANT"), False),
    "mesh": Pattern(
        ("CORNER", "SHALLOW CROSS/DRAG", "IN/DIG"), ("IN/DIG", "SHALLOW CROSS/DRAG"), False
    ),
    "flood": Pattern(("GO", "DEEP OUT", "QUICK OUT"), ("POST", "SHALLOW CROSS/DRAG"), True),
    "dagger": Pattern(("IN/DIG", "GO", "SHALLOW CROSS/DRAG"), ("HITCH/CURL", "SLANT"), True),
    "verticals": Pattern(("GO", "GO", "GO"), ("GO", "GO"), True),
    "post wheel": Pattern(("POST", "WHEEL", "QUICK OUT"), ("IN/DIG", "HITCH/CURL"), True),
}


def pattern(rng: random.Random, route: str | None, at: int, air: float | None) -> str:
    """A pattern for a pass: one with the target's charted `route` where he lines up (`at`
    outside in on his side), else one with it anywhere, else one as deep as the ball went
    (`air`; None for a sack or a scramble: any)."""
    names = sorted(PATTERNS)
    there = [n for n in names if route and _at(PATTERNS[n].near, at) == route]
    anywhere = [n for n in names if route and route in PATTERNS[n].near + PATTERNS[n].far]
    deep = air is not None and air >= DEEP_CATCH
    by_air = [n for n in names if air is None or PATTERNS[n].deep == deep]
    return rng.choice(there or anywhere or by_air)


def _at(routes: tuple[str, ...], i: int) -> str:
    return routes[min(i, len(routes) - 1)]


def route_of(name: str, near: bool, i: int) -> str:
    """The route a pattern gives the `i`th man outside in on the near or far side."""
    p = PATTERNS[name]
    return _at(p.near if near else p.far, i)


def shape(route: str, out: float) -> list[Point]:
    """A route's points from where he lined up; `out` is +1 or -1, toward his sideline."""
    return [(x, y * out) for x, y in SHAPES.get(route, SHAPES["HITCH/CURL"])]


def target_path(route: str | None, catch: Point) -> list[Point]:
    """The target's route as the ball finds him: its points before the catch, from where
    he lined up (`catch` is the catch, from there too). Its stem and break are the
    route's; where it ends is the record's."""
    dx, dy = catch
    stem = max(0.0, dx)
    match route:
        case "QUICK OUT" | "DEEP OUT" | "IN/DIG":  # up to the depth, then across
            path = [(stem + 0.5, 0.0)]
        case "SLANT" | "SHALLOW CROSS/DRAG":  # a step or two, then in
            path = [(min(1.5, stem), 0.0)]
        case "HITCH/CURL":  # past it, then back to it
            path = [(stem + 1.5, dy * 0.3)]
        case "GO":
            path = [(stem * 0.5, dy * 0.3)]
        case "POST" | "CORNER":  # a stem, then the angle
            path = [(max(stem * 0.4, min(stem - 8.0, 12.0)), 0.0)]
        case "TEXAS/ANGLE":
            path = [(min(2.0, stem * 0.5 + 1.0), -dy * 0.4)]
        case "WHEEL" if dx > 6:
            path = [(0.5, dy * 0.6), (min(4.0, dx * 0.3), dy)]
        case "SCREEN" | "SWING" | "WHEEL":
            path = []
        case _:  # nobody charted it: a stem toward the catch
            path = [(stem * 0.6, 0.0)]
    return [q for q in path if abs(q[0]) + abs(q[1]) > 0.5]


@dataclass(frozen=True)
class Run:
    """A run concept: the gaps it hits, how it looks, how often a team calls it (`share`),
    and its fit with each outcome (absent is 1)."""

    gaps: tuple[str, ...]  # "guard", "tackle", "end"
    share: float
    pull: bool = False  # the backside guard pulls through the hole to lead
    jab: bool = False  # the back steps away first (a counter)
    draw: bool = False  # the passer drops as if to pass and hands off late
    fit: Mapping[str, float] | None = None
    situations: Mapping[str, float] | None = None  # how much likelier by situation


# The record names none of these: guesses at a league's mix, weighed by fit.
RUNS: dict[str, Run] = {
    "inside zone": Run(("guard", "tackle"), 0.40),
    "outside zone": Run(("tackle", "end"), 0.25),
    "power": Run(("guard", "tackle"), 0.15, pull=True, fit={"stuffed": 1.2, "run": 1.1},
                 situations={"short": 2.0}),
    "counter": Run(("guard", "tackle"), 0.10, pull=True, jab=True, fit={"long run": 1.4}),
    "draw": Run(("guard",), 0.08, draw=True, fit={"long run": 1.3, "stuffed": 0.8},
                situations={"long": 3.0, "short": 0.2}),
}  # fmt: skip


def run(rng: random.Random, gap: str, where: str, result: Outcome) -> str:
    """A run concept for a run through `gap` in situation `where` that came to `result`."""
    names = sorted(n for n, r in RUNS.items() if gap in r.gaps) or ["inside zone"]
    weights = [
        RUNS[n].share * (RUNS[n].fit or {}).get(result, 1.0)
        * (RUNS[n].situations or {}).get(where, 1.0)
        for n in names
    ]  # fmt: skip
    return rng.choices(names, weights=weights)[0]


# What each call makes likely: an event kind and its chance on the down (first guesses;
# the client chooses among them where they fit). Kinds name the events the choreographer
# draws: on the line, in coverage, in the backfield.
LIKELY: dict[str, dict[str, float]] = {
    "inside zone": {"blockerLosesFeet": 0.15, "cutback": 0.3},
    "outside zone": {"blockerLosesFeet": 0.15, "cutback": 0.35},
    "power": {"pancake": 0.25, "pullerMisses": 0.15},
    "counter": {"pancake": 0.2, "pullerMisses": 0.2, "linebackerBites": 0.3},
    "draw": {"rushersRunPast": 0.5},
    "sneak": {"pileDriven": 0.6},
    "play action": {"linebackerBites": 0.5},
    "rpo": {"readerPicksWrong": 0.3},
    "screen": {"rushersOverrun": 0.5, "leadBlock": 0.4},
    "dropback": {"receiverSlips": 0.05, "dbSlips": 0.05},
    # Coverages, on a pass.
    "man": {"dbSlips": 0.1, "jam": 0.2, "crossingCollide": 0.1},
    "zone": {"zoneGap": 0.25, "mixUp": 0.08},
    # Five or more rushing.
    "blitz": {"hurriedThrow": 0.35, "nobodyDeep": 0.2},
}


def likely(concept: str, coverage: str, passing: bool, rushers: int) -> dict[str, float]:
    """The events both calls make likely: each kind's chance, the larger where two name it."""
    keys = [concept]
    if passing and (coverage in COVERAGES or coverage in ALIASES):
        keys.append("man" if shell(coverage).man else "zone")
    if passing and rushers >= 5:
        keys.append("blitz")
    out: dict[str, float] = {}
    for k in keys:
        for kind, p in LIKELY.get(k, {}).items():
            out[kind] = max(out.get(kind, 0.0), p)
    return out
