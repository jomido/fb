"""A PartialDown filled into a Down: only true fills. Pure.

A **true fill** shapes bad or missing data from an older source so that the down looks
like one from the newest (play by play, participation 2016+, FTN 2022+). Each one is named
in the Down's `filled`. Nothing the newest source lacks is filled: not the route where
participation has none, not coverage on a run, not what happened after the snap (out of
the pocket, a throwaway, a drop, a contested ball, a created catch), not a hash on a kick
that has no chained one (it goes in the middle).

What is filled, and from what:

- **The hash** (FTN only): chained from the last down (downs.py), else in the middle for a
  try or a kick, else one of the three, seeded.
- **The look at the snap**, on a scrimmage down: where the QB takes the snap, both
  personnel groups, the box, blitzers and motion, from the team's habit that season
  (tendencies.py: the team's counts pulled toward the league's, the league's from
  `era.json` when the season has none). A dropback also gets its rushers and pressure, and
  before 2018 its coverage (the habit plain, never weighed by the outcome), with man or
  zone from that. Before 2022 the concept (play action, an RPO, a screen) too.
- **Personnel that cannot add up** (more than eleven: fewer is a man short, and four
  linemen an odd set, both facts) is shaped to: a tight end, a back, a lineman fewer until
  it fits; a defense of more than eleven, or one that cannot be read, is a 4-2-5.
- **The 22 men** where participation is missing: the men the record names, then unnamed
  men (`person` None) making up each side's personnel, each at a position with that
  position's median height and weight in the game's rosters. A kick's unnamed men have no
  position: no source says who is on a kick unit before participation.
- **A throw's depth and side** before 2006 (`air_yards`), from the team's habit (short or
  deep, and which side); **its time** before 2016 (participation's time to throw), and
  where the record's is impossible (under half a second), from its depth.
- **A punt's distance or a kickoff's landing** where the record has none (but not a
  kickoff out of bounds: the record keeps the 40, never where it went out).
- **The length** where it is not timed (lengths.py).
"""

import random
from collections import Counter
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from typing import Literal

from fb.nfl import lengths, tendencies
from fb.nfl.down import Beat, Down, Lane, Look, Man, PartialDown, QbLocation, Spot, Unit
from fb.nfl.evidence import GROUPS, HASH
from fb.nfl.tendencies import Counts

KICKS = ("punt", "kickoff", "field goal", "extra point")
MAN_COVERAGES = frozenset({"cover 0", "cover 1", "2 man"})
LANES: dict[str, Lane] = {"left": "left", "middle": "middle", "right": "right"}
PARTICIPATION, COVERAGE, FTN, AIR_YARDS = 2016, 2018, 2022, 2006
PUNT_DISTANCE = (38.0, 50.0)  # yards, when the record has none
KICKOFF_SHORT = 5.0  # a kickoff with no distance comes down this much short of the goal, at most
QUICKEST_THROW = 0.5  # seconds: a time to throw under this is bad data
QB_LOCATIONS: dict[str, QbLocation] = {
    "shotgun": "shotgun", "under center": "under center", "pistol": "pistol",
}  # fmt: skip
# Unnamed men take positions in these orders, after those the record names.
ORDER: dict[str, tuple[str, ...]] = {
    "OL": ("C", "G", "G", "T", "T", "T", "G"),
    "DL": ("DE", "DE", "DT", "DT", "NT", "DE"),
    "LB": ("OLB", "OLB", "ILB", "ILB", "OLB"),
    "DB": ("CB", "CB", "FS", "SS", "CB", "CB", "SS", "FS"),
    "QB": ("QB",),
    "RB": ("RB", "FB", "RB"),
    "TE": ("TE", "TE", "TE"),
    "WR": ("WR", "WR", "WR", "WR", "WR"),
}

Builds = Mapping[str, tuple[int | None, int | None]]  # position or group -> (height, weight)


@dataclass
class Styles:
    """How the two teams played that season (tendencies.measure), and the league."""

    offense: Counts = field(default_factory=dict)
    defense: Counts = field(default_factory=dict)
    league: Counts = field(default_factory=dict)


def group(pos: str | None) -> str | None:
    """A position's group: QB, RB, TE, WR, OL, DL, LB or DB; None for a kicker, a snapper..."""
    return "QB" if pos == "QB" else GROUPS.get(pos or "")


def fill(
    p: PartialDown,
    *,
    seq: int,
    season: int,
    styles: Styles,
    seed: str,
    refs: Mapping[str, str],
    builds: Builds,
    chained: float | None = None,
) -> Down:
    """The down filled to the newest data's shape, its people as refs (a person without one
    is unnamed), its id `seq`. `chained` is the hash the last down left (downs.py)."""
    rng = random.Random(f"{seed}:{p.id}")
    filled: list[str] = []
    kick = p.concept in KICKS
    try_ = p.two_point or p.concept == "extra point"
    where = tendencies.situation(
        p.down, p.distance, 100 - p.yardline if p.yardline is not None else None
    )
    kinds: tuple[Literal["pass", "run"], ...] = (
        ("pass",) if p.dropback else ("run",) if p.dropback is False else ("pass", "run")
    )

    def pick(unit: Literal["off", "def"], feature: str) -> str | None:
        team = styles.offense if unit == "off" else styles.defense
        mix: dict[str, float] = {}
        for k in kinds:
            for v, w in tendencies.shares(
                team, styles.league, f"{unit}.{feature}|{where}|{k}"
            ).items():
                mix[v] = mix.get(v, 0.0) + w
        if not mix:
            return None
        values = sorted(mix)
        return rng.choices(values, weights=[mix[v] for v in values])[0]

    def number(unit: Literal["off", "def"], feature: str) -> int | None:
        v = pick(unit, feature)
        return int(v) if v is not None and v.isdigit() else None

    # The hash.
    hash_ = p.hash
    if hash_ is None:
        hash_ = (
            0.0 if try_
            else chained if chained is not None
            else 0.0 if kick
            else rng.choice((-HASH, 0.0, HASH))
        )  # fmt: skip
        filled.append("hash")

    # The look at the snap, on a scrimmage down.
    look = p.look.model_copy()
    concept = p.concept
    if not kick:
        scrimmage: dict[str, Callable[[], object]] = {
            "formation": lambda: QB_LOCATIONS.get(pick("off", "formation") or ""),
            "offense_personnel": lambda: pick("off", "personnel"),
            "linemen": lambda: number("off", "linemen"),
            "defense_personnel": lambda: pick("def", "personnel"),
            "box": lambda: number("def", "box"),
            "blitzers": lambda: number("def", "blitzers"),
            "motion": lambda: {"yes": True, "no": False}.get(pick("off", "motion") or ""),
        }
        if p.dropback:
            scrimmage["rushers"] = lambda: number("def", "rushers")
        for name, make in scrimmage.items():
            if getattr(look, name) is None and (v := make()) is not None:
                setattr(look, name, v)
                filled.append(f"look.{name}")
        label = pick("def", "coverage") if p.dropback and season < COVERAGE else None
        if look.coverage is None and label is not None:
            look.coverage, look.man = label, label in MAN_COVERAGES
            filled += ["look.coverage", "look.man"]
        if concept is None and season < FTN:
            chosen = pick("off", "concept")
            if chosen not in (None, "plain"):
                concept = chosen
                filled.append("concept")
        _shape_personnel(look, filled)
    pressure = p.pressure
    if p.dropback and pressure is None:
        said = pick("def", "pressure")
        if said is not None:
            pressure = said == "yes"
            filled.append("pressure")

    # The beats.
    beats = [b.model_copy(deep=True) for b in p.beats]
    _fill_throw(beats, season, rng, lambda: pick("off", "pass"), filled)
    _fill_kick(beats, p, rng, filled)

    # The 22 men.
    men = [m.model_copy() for m in p.players]
    if len(men) < 22:
        men = _the_22(men, look, kick, builds)
        filled.append("players")

    # The length.
    length = p.length
    dead = any(b.kind == "foul" and b.dead for b in beats)
    if length is None and not p.wiped and not dead:
        length = lengths.length_of(p.model_copy(update={"beats": beats}))
        filled.append("length")

    def ref(person: str | None) -> str | None:
        return refs.get(person) if person is not None else None

    def names(who: list[str]) -> list[str]:
        return [r for w in who if (r := refs.get(w)) is not None]

    def named(bs: list[Beat]) -> list[Beat]:
        return [b.model_copy(update={"who": names(b.who)}) for b in bs]

    kept = p.model_dump(
        exclude={"id", "hash", "look", "players", "concept", "pressure", "beats", "length",
                 "chain", "qb_hit", "snapped"}
    )  # fmt: skip
    return Down(
        **kept,
        id=str(seq),
        hash=hash_,
        look=look,
        players=[m.model_copy(update={"person": ref(m.person)}) for m in men],
        concept=concept,
        pressure=pressure,
        beats=named(beats),
        length=length,
        chain=named(p.chain),
        qb_hit=names(p.qb_hit),
        snapped=ref(p.snapped),
        filled=filled,
    )


def _shape_personnel(look: Look, filled: list[str]) -> None:
    """Personnel of more than eleven, shaped so it fits (bad data)."""
    code = look.offense_personnel
    if code is not None and len(code) == 2 and code.isdigit():
        backs, ends = int(code[0]), int(code[1])
        linemen = look.linemen or 5
        changed = False
        while 10 - linemen - backs - ends < 0:
            if ends:
                ends -= 1
            elif backs:
                backs -= 1
            else:
                linemen -= 1
            changed = True
        if changed:
            look.offense_personnel, look.linemen = f"{backs}{ends}", linemen
            filled.append("look.offense_personnel")
    d = look.defense_personnel
    if d is not None:
        parts = d.split("-")
        if len(parts) != 3 or not all(x.isdigit() for x in parts) or sum(map(int, parts)) > 11:
            look.defense_personnel = "4-2-5"
            filled.append("look.defense_personnel")


def _fill_throw(
    beats: list[Beat],
    season: int,
    rng: random.Random,
    habit: Callable[[], str | None],
    filled: list[str],
) -> None:
    """A throw's depth and side before air yards, and its time before participation (or an
    impossible one): an incompletion lands where the throw went."""
    i = next((i for i, b in enumerate(beats) if b.kind == "throw"), None)
    if i is None:
        return
    throw = beats[i]
    at = throw.at or Spot()
    if at.x is None:
        depth, _, side = (habit() or "short middle").partition(" ")
        lane = LANES.get(side)
        at = Spot(
            x=round(rng.uniform(2, 12) if depth == "short" else rng.uniform(16, 32), 1),
            lane=at.lane or lane,
        )
        throw.at = at
        filled.append(f"beats.{i}.at")
        for j, b in enumerate(beats):
            if b.kind == "incomplete" and (b.at is None or b.at.x is None):
                b.at = Spot(x=at.x, lane=(b.at.lane if b.at else None) or at.lane)
                filled.append(f"beats.{j}.at")
    bad = throw.t is not None and throw.t < QUICKEST_THROW
    if (throw.t is None and season < PARTICIPATION) or bad:
        air = at.x or 0.0
        window = (
            (0.9, 1.3) if air < 0 else (1.5, 2.2) if air < 8
            else (2.2, 2.9) if air < 20 else (2.6, 3.3)
        )  # fmt: skip
        throw.t = round(rng.uniform(*window), 2)
        filled.append(f"beats.{i}.t")


def _fill_kick(beats: list[Beat], p: PartialDown, rng: random.Random, filled: list[str]) -> None:
    """A punt's distance, or a kickoff's landing (not one out of bounds), where the record
    has none."""
    if p.yardline is None:
        return
    to_goal = 100.0 - p.yardline
    out = any(b.kind == "dead" and b.how == "outOfBounds" for b in beats)
    for i, b in enumerate(beats):
        if b.kind not in ("punt", "kickoff") or (b.at is not None and b.at.x is not None):
            continue
        if b.kind == "kickoff" and out:
            continue
        x = (
            min(to_goal, rng.uniform(*PUNT_DISTANCE)) if b.kind == "punt"
            else to_goal - rng.uniform(0.0, KICKOFF_SHORT)
        )  # fmt: skip
        b.at = Spot(x=round(x, 1), lane=b.at.lane if b.at else None)
        filled.append(f"beats.{i}.at")


def _the_22(men: list[Man], look: Look, kick: bool, builds: Builds) -> list[Man]:
    """The men the record names, then unnamed men making up each side to eleven: at the
    positions its personnel leaves open (none on a kick)."""
    out = list(men)
    for unit in ("offense", "defense"):
        mine = [m for m in men if m.unit == unit]
        missing = 11 - len(mine)
        named = Counter(m.pos for m in mine)
        open_: list[str | None] = []
        for g, n in ({} if kick else _groups(unit, look)).items():
            had = sum(k for pos, k in named.items() if group(pos) == g)
            # The group's positions in order, less those its named men hold.
            held = Counter({pos: k for pos, k in named.items() if group(pos) == g})
            free: list[str] = []
            for pos in ORDER[g]:
                if held[pos] > 0:
                    held[pos] -= 1
                else:
                    free.append(pos)
            open_ += free[: max(0, n - had)]
        open_ += [None] * max(0, missing - len(open_))
        out += [_unnamed(unit, pos, builds) for pos in open_[: max(0, missing)]]
    return out


def _groups(unit: Unit, look: Look) -> dict[str, int]:
    """How many of each group the side's personnel puts on the field."""
    if unit == "offense":
        code = look.offense_personnel or "11"
        backs, ends = (int(code[0]), int(code[1])) if code.isdigit() and len(code) == 2 else (1, 1)
        linemen = look.linemen or 5
        return {"QB": 1, "OL": linemen, "RB": backs, "TE": ends,
                "WR": max(0, 10 - linemen - backs - ends)}  # fmt: skip
    parts = (look.defense_personnel or "4-2-5").split("-")
    dl, lb, db = (int(x) for x in parts) if len(parts) == 3 else (4, 2, 5)
    return {"DL": dl, "LB": lb, "DB": db}


def _unnamed(unit: Unit, pos: str | None, builds: Builds) -> Man:
    height, weight = (
        builds.get(pos or "") or builds.get(group(pos) or "") or builds.get("", (None, None))
    )
    return Man(person=None, unit=unit, pos=pos, height=height, weight=weight)
