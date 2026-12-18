"""A game's downs as the client gets them: each PartialDown filled (fill.py) in the order of
play, the hash chained from one snap to the next. Pure.

Where the ball sits across the field is a fact only from FTN (2022+). Before that it is
chained, as the officials spot it, from what the record says of where the last down
ended: its side of the field (`lane`). A down that ends out of bounds, or tackled on one
side, puts the next snap on that side's hash; anything else (tackled in the middle, an
incompletion, a spike, a sack, a kneel, a foul that stops the play) leaves it where it
was. Checked against FTN's hashes (2023), that is right for 83.5% of snaps: 88% after a
tackle to a side, 97% after an incompletion or a run out of bounds, 55% after a tackle in
the middle (moving those to the middle hash was right for 24%). A kick, a fumble or a
touchdown breaks the chain, and a change of possession mirrors it, because a down sees
the field from its offense.
"""

import statistics
from collections.abc import Callable, Mapping, Sequence

from fb.nfl import evidence
from fb.nfl.down import Down
from fb.nfl.fill import KICKS, Builds, Styles, fill, group
from fb.nfl.models import RosterEntry

HASH = evidence.HASH
Row = evidence.Row
SIDES = {"left": -HASH, "right": HASH}
BREAKS = frozenset({"touchdown", "attempt", "fairCatch", "dead", "fumble", "muff", "blocked"})
STAYS = frozenset({"incomplete", "spike", "sack", "kneel"})
ENDS = frozenset({"tackle", "outOfBounds", *STAYS})


def next_hash(d: Down) -> float | None:
    """Where the next snap goes across the field, from this down's offense's view; None
    when the chain breaks."""
    if d.wiped or any(b.kind == "foul" and b.dead for b in d.beats):
        return d.hash
    if d.concept in KICKS or d.chain or any(b.kind in BREAKS for b in d.beats):
        return None
    end = next((b for b in reversed(d.beats) if b.kind in ENDS), None)
    if end is None:
        return None
    if end.kind in STAYS:
        return d.hash
    lane = end.at.lane if end.at else None
    return SIDES.get(lane or "", d.hash)


def builds_of(roster: Sequence[RosterEntry]) -> Builds:
    """Median height and weight by position, by group, and over everyone (`""`): for the
    men the record does not name (fill.py)."""
    by: dict[str, list[RosterEntry]] = {}
    for r in roster:
        for key in {r.position, group(r.position) or r.position, ""}:
            by.setdefault(key, []).append(r)

    def median(xs: list[int | None]) -> int | None:
        known = [x for x in xs if x]
        return round(statistics.median(known)) if known else None

    return {
        k: (median([r.height for r in v]), median([r.weight for r in v])) for k, v in by.items()
    }


def where(row: Row) -> str:
    """Where a down is in the game, for a person: 'Q3 15:00 (play 401)'."""
    play = f"play {int(float(row['play_id']))}"
    qtr, time = row.get("qtr"), row.get("time")
    return f"Q{int(float(qtr))} {time} ({play})" if qtr is not None and time else play


def game_downs(
    rows: Sequence[Row],
    roster: Sequence[RosterEntry],
    styles_for: Callable[[str | None, str | None], Styles],
    *,
    seed: str,
    season: int,
    refs: Mapping[str, str],
    seqs: Mapping[int, int],
    missed: list[str] | None = None,
) -> dict[int, Down]:
    """Every down of a game, by play id. `rows` are the source rows in the order of play
    (build.in_order's); `styles_for(offense, defense)` gives the two teams' styles by
    franchise key; `refs` each person's ref; `seqs` each play's seq. Each down the record
    cannot tell goes to `missed` as "Q1 15:00 (play N): why"."""
    out: dict[int, Down] = {}
    by_id: Mapping[str, RosterEntry] = {r.person_id: r for r in roster}
    builds = builds_of(roster)
    spot: float | None = None
    team: str | None = None
    for row, after in zip(rows, evidence.following(rows), strict=True):
        p = evidence.partial(row, by_id, after)
        if p is None:
            continue  # a timeout, a comment: the ball stays
        if isinstance(p, evidence.Skip):
            if missed is not None:
                missed.append(f"{where(row)}: {p.reason}")
            spot = None
            continue
        offense, defense = row.get("posteam"), row.get("defteam")
        if spot is not None and team is not None and offense != team:
            spot = -spot
        d = fill(
            p, seq=seqs.get(int(p.id), 0), season=season, styles=styles_for(offense, defense),
            seed=seed, refs=refs, builds=builds, chained=spot,
        )  # fmt: skip
        out[int(p.id)] = d
        spot, team = next_hash(d), offense
    return out
