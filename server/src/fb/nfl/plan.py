"""A game's downs as they will be drawn: each PartialCall completed in the
order of play, the ball carried across the field from one snap to the next.
Pure.

Where the ball sits across the field is a fact only from FTN (2022+). Before
that it is chained, as the officials spot it: the next snap starts where this
play ended, a ball dead outside the hashes comes in to the nearer hash, one
out of bounds goes to that side's hash, and an incompletion, a spike or a foul
that stops the play puts it back where it was. A kick, a fumble or a
touchdown breaks the chain (completion picks a hash), and a change of
possession mirrors it, because a call sees the field from its offense.
"""

from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass

from fb.nfl import evidence, transform
from fb.nfl.call import (
    Attempt,
    Dead,
    FairCatch,
    Foul,
    Fumble,
    OutOfBounds,
    PartialCall,
    PlayCall,
    Touchdown,
)
from fb.nfl.complete import PLAY_ENDS, Completed, Styles, complete, length
from fb.nfl.models import RosterEntry

HASH = evidence.HASH

Row = evidence.Row


@dataclass
class Planned:
    done: Completed
    length: float  # seconds from the snap to the whistle, as drawn


def next_spot(p: PartialCall, call: PlayCall) -> float | None:
    """Where the next snap goes across the field, from this offense's view (the record's:
    on a kickoff the receiving team, though the call is drawn from the kicking team's);
    None when the chain breaks."""
    spot = _next_spot(p, call)
    return -spot if spot is not None and call.concept == "kickoff" else spot


def _next_spot(p: PartialCall, call: PlayCall) -> float | None:
    here = call.situation.hash
    foul = next((b for b in call.beats if isinstance(b, Foul)), None)
    if p.wiped or (foul is not None and foul.dead and foul.t <= 0):
        return here  # enforced from the previous spot
    loose = next((b for b in call.beats if isinstance(b, Fumble)), None)
    # An onside kick has no end before its loose ball: where it was fallen on.
    end = next((b for b in call.beats if b.kind in PLAY_ENDS), loose)
    if end is None or isinstance(end, Touchdown | Attempt | FairCatch | Dead):
        return None
    back = next((b for b in call.beats if b.kind in PLAY_ENDS and b is not end), None)
    if loose is not None and back is not None:  # run back: where the return ended
        end = back
        if isinstance(end, Touchdown):
            return None
    elif loose is not None:  # where it was fallen on, or the side it went out
        y = loose.lands[1]
        if loose.by is None:
            return HASH if y > 0 else -HASH
        return round(max(-HASH, min(HASH, here + y)), 2)
    if isinstance(end, OutOfBounds):
        return HASH if end.at[1] > 0 else -HASH
    at = getattr(end, "at", None)
    if end.kind in ("incomplete", "spike") or at is None:
        return here
    return round(max(-HASH, min(HASH, here + at[1])), 2)


def _where(row: Row) -> str:
    """Where a down is in the game, for a person: 'Q3 15:00 (play 401)'."""
    play = f"play {int(float(row['play_id']))}"
    qtr, time = row.get("qtr"), row.get("time")
    return f"Q{int(float(qtr))} {time} ({play})" if qtr is not None and time else play


def plan_game(
    rows: Sequence[Row],
    roster: Sequence[RosterEntry],
    styles_for: Callable[[str | None, str | None], Styles],
    seed: str,
    warnings: list[str],
    undrawn: list[str] | None = None,
) -> dict[int, Planned]:
    """Every down of a game, by play id. `rows` are the source rows in the
    order of play (build.in_order's); `styles_for(offense, defense)` gives
    the two teams' styles by franchise key. A down completion can't draw is
    a warning (and a bug in completion), never a failed build. Each down not
    drawn, skipped or failed, goes to `undrawn` as "play N: why"."""
    missed = undrawn if undrawn is not None else []
    by_id: Mapping[str, RosterEntry] = {r.person_id: r for r in roster}
    out: dict[int, Planned] = {}
    spot: float | None = None
    team: str | None = None
    for row, after in zip(rows, evidence.following(rows), strict=True):
        p = evidence.partial(row, by_id, after)
        if p is None:
            continue  # a timeout, a comment: the ball stays
        if isinstance(p, evidence.Skip):
            missed.append(f"{_where(row)}: {p.reason}")
            spot = None
            continue
        play = transform.play(row, 0)
        offense, defense = play.posteam, play.defteam
        if spot is not None and team is not None and offense != team:
            spot = -spot
        try:
            done = complete(p, styles_for(offense, defense), f"{seed}:{p.id}", spot)
        except Exception as e:  # noqa: BLE001: one bad down must not lose the game
            warnings.append(f"play {p.id}: could not be drawn ({type(e).__name__}: {e})")
            missed.append(f"{_where(row)}: could not be drawn")
            spot = None
            continue
        out[int(p.id)] = Planned(done, length(done.call))
        spot, team = next_spot(p, done.call), offense
    return out
