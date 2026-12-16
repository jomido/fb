"""A source row to a PartialCall: what the record says about one down. Pure.

Scrimmage downs become PartialCalls: runs, passes (with sacks and
scrambles), kneels, spikes, two-point tries and no-play fouls; so do kicks at
the posts (field goals and extra points), with how they missed from the
description's keywords (capture.py flags), and punts: nobody returned (fair
caught, downed, out of bounds, touchbacks: the record's `kick_distance` is
where) or returned (`return_yards` back from there); and kickoffs, drawn from the
kicking team's side (the record's posteam receives): fair caught, touchbacks, out of
bounds, or returned. A fumble fallen on where it came to rest, by either side (`lost` to
the defense), or out of bounds, follows its down's end (an interception's return too),
or ends in the end zone ahead; one run back follows it with the return's end; a snap
fumbled is a muff, then that fumble; one bobbled and gathered in is a `bobble`, and a
fumble after that is the record's second; a kick blocked and fallen on is a block, then
that fumble. Free kicks, blocked kicks run back, scored or ending in a safety, two
fumbles through different hands, direct snaps to another man fumbled, and laterals are
`Skip`s with a reason (plans/current.md: later), and rows that are not plays at all
(timeouts, quarter ends) are None.

What each fact rests on (nflverse column names):
- the spot where the play ends is `yards_gained` downfield; a catch or an
  incompletion lands `air_yards` downfield; the side is `pass_location` or
  `run_location`, from the offense's view (left, middle, right);
- an interception's return runs back `return_yards` from the catch;
- the throw happens at participation's `time_to_throw` (filled on nearly
  every completion, rarely anything else);
- the length is the snap to the whistle, from `time_of_day` and
  `end_clock_time`, as build.py measures it;
- the hash is FTN's `starting_hash` (2022+), as the offense sees it: after
  a play out of bounds on its left, the next snap starts on L (2023: 1675
  to 37, and the same on the right). Before 2022, chaining fills it (not
  here).
- Every no-play foul is play_type_nfl PENALTY, whether called before the
  snap or during a play that was then wiped out: the foul's type tells
  them apart (`PRE_SNAP`). A wiped play keeps its look but nothing of what
  happened.

The people in a PartialCall are gsis ids: it never leaves the server.
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Literal

from fb.nfl import transform
from fb.nfl.call import (
    DeadHow,
    KickResult,
    Lane,
    Look,
    PartialBeat,
    PartialCall,
    PartialPlayer,
    QbLocation,
    Spot,
    Unit,
)
from fb.nfl.models import Play, RosterEntry

Row = dict[str, Any]

HASH = 3.1  # yards from the middle of the field to a hash

# Fouls that stop play before the snap. Every other no-play foul wiped out a play.
PRE_SNAP = frozenset({
    "False Start", "Delay of Game", "Encroachment", "Neutral Zone Infraction",
    "Defensive Delay of Game", "Illegal Substitution", "Offensive Too Many Men on Field",
    "Defensive Too Many Men on Field",
})  # fmt: skip

TACKLERS = (
    "solo_tackle_1", "solo_tackle_2", "tackle_with_assist_1", "tackle_with_assist_2",
    "assist_tackle_1", "assist_tackle_2", "assist_tackle_3", "assist_tackle_4",
)  # fmt: skip
OFFENSE_ROLES = ("passer", "rusher", "receiver")
DEFENSE_ROLES = (
    "sack", "half_sack_1", "half_sack_2", "interception", "pass_defense_1", "pass_defense_2",
    "qb_hit_1", "qb_hit_2",
)  # fmt: skip
KICKS = frozenset({"kickoff", "punt", "field_goal", "extra_point"})
AT_POSTS = {"field_goal": "field goal", "extra_point": "extra point"}  # kicks drawn: concept
SNAP_TYPES = frozenset({"run", "pass", "qb_kneel", "qb_spike", "no_play"})
MOVED = 3.0  # yards: a fumble recovered and carried further was run on with (later)
SHORT_KICK = 30.0  # yards: a kickoff shorter, not caught, is an onside try (or a squib)

# Participation's formation: the QB's alignment (2023+), or the set (2016-22).
ALIGNMENTS: dict[str, QbLocation] = {
    "SHOTGUN": "shotgun", "UNDER CENTER": "under center", "PISTOL": "pistol",
}  # fmt: skip
SETS = frozenset({"SINGLEBACK", "I_FORM", "EMPTY", "JUMBO", "WILDCAT"})
# Personnel text is by group (2016-22: '1 RB, 1 TE, 3 WR', '4 DL, 2 LB, 5 DB';
# linemen only when not five) or by position (2023+: '1 C, 2 G, 1 QB, 1 RB...').
GROUPS = {
    "RB": "RB", "FB": "RB", "HB": "RB", "TE": "TE", "WR": "WR",
    "OL": "OL", "T": "OL", "G": "OL", "C": "OL", "OT": "OL", "OG": "OL",
    "DL": "DL", "DE": "DL", "DT": "DL", "NT": "DL",
    "LB": "LB", "ILB": "LB", "OLB": "LB", "MLB": "LB",
    "DB": "DB", "CB": "DB", "FS": "DB", "SS": "DB", "S": "DB", "SAF": "DB",
}  # fmt: skip
QB_LOCATIONS: dict[str, QbLocation] = {"S": "shotgun", "U": "under center", "P": "pistol"}
HASHES = {"L": -HASH, "M": 0.0, "R": HASH}
CONCEPTS = (  # FTN flag, concept; the first that is set wins
    ("ftn_qb_sneak", "sneak"), ("ftn_rpo", "rpo"), ("ftn_screen_pass", "screen"),
    ("ftn_play_action", "play action"), ("ftn_trick_play", "trick"),
)  # fmt: skip


@dataclass
class Skip:
    """A real down the method does not draw yet."""

    reason: str


def _ids(row: Row, *roles: str) -> list[str]:
    return [str(row[f"{r}_player_id"]) for r in roles if row.get(f"{r}_player_id")]


def _lane(v: Any) -> Lane | None:
    return v if v in ("left", "middle", "right") else None


def _num(row: Row, key: str) -> float | None:
    v = row.get(key)
    return None if v is None or isinstance(v, str) or v != v else float(v)


def _int(row: Row, key: str) -> int | None:
    v = _num(row, key)
    return None if v is None else round(v)


def _length(p: Play) -> float | None:
    live = transform.live_time(p)
    return None if live is None else round(live, 2)


def _groups(text: Any) -> dict[str, int]:
    out: dict[str, int] = {}
    for part in str(text or "").split(","):
        n, _, pos = part.strip().partition(" ")
        if n.isdigit() and pos in GROUPS:
            out[GROUPS[pos]] = out.get(GROUPS[pos], 0) + int(n)
    return out


def offense_personnel(text: Any) -> str | None:
    """'11' (backs, tight ends) from either era's personnel text."""
    g = _groups(text)
    return f"{g.get('RB', 0)}{g.get('TE', 0)}" if "WR" in g or "RB" in g or "TE" in g else None


def linemen(text: Any) -> int | None:
    """Offensive linemen: listed by position (2023+), or by group only when not five."""
    g = _groups(text)
    return g.get("OL", 5) if g else None


def defense_personnel(text: Any) -> str | None:
    """'4-2-5' (linemen, linebackers, backs) from either era's personnel text."""
    g = _groups(text)
    return f"{g.get('DL', 0)}-{g.get('LB', 0)}-{g.get('DB', 0)}" if "DB" in g else None


def alignment(row: Row) -> QbLocation | None:
    """Where the QB takes the snap: participation's word when it gives one,
    then FTN's, else play-by-play's shotgun flag (pistol reads as under center)."""
    said = ALIGNMENTS.get(str(row.get("part_offense_formation"))) or QB_LOCATIONS.get(
        str(row.get("ftn_qb_location"))
    )
    if said:
        return said
    if row.get("shotgun") is None:
        return None
    return (
        "shotgun"
        if row["shotgun"] or row.get("part_offense_formation") == "EMPTY"
        else "under center"
    )


def offense_set(row: Row) -> str | None:
    """The 2016-22 set beyond the QB: singleback, i form, empty, jumbo, wildcat."""
    raw = row.get("part_offense_formation")
    return str(raw).lower().replace("_", " ") if raw in SETS else None


def look(row: Row, p: Play) -> Look:
    charted = any(k.startswith("ftn_") for k in row)
    coverage = row.get("part_defense_coverage_type")
    man_zone = row.get("part_defense_man_zone_type")
    return Look(
        formation=alignment(row),
        set=offense_set(row),
        offense_personnel=offense_personnel(row.get("part_offense_personnel")),
        linemen=linemen(row.get("part_offense_personnel")),
        defense_personnel=defense_personnel(row.get("part_defense_personnel")),
        box=_int(row, "part_defenders_in_box"),
        rushers=_int(row, "part_number_of_pass_rushers"),
        blitzers=_int(row, "ftn_n_blitzers") if charted else None,
        backfield=_int(row, "ftn_n_offense_backfield") if charted else None,
        coverage=coverage.lower().replace("_", " ") if coverage else None,
        man={"MAN_COVERAGE": True, "ZONE_COVERAGE": False}.get(man_zone or ""),
        no_huddle=p.no_huddle,
        motion=bool(row["ftn_motion"]) if "ftn_motion" in row else None,
    )


def players(row: Row, p: Play, roster: Mapping[str, RosterEntry]) -> list[PartialPlayer]:
    """All 22 from participation (positions from it, 2023+, or the roster);
    else everyone the row names, sided by roster."""

    def one(pid: str, unit: Unit, pos: str | None) -> PartialPlayer:
        r = roster.get(pid)
        return PartialPlayer(
            person=pid,
            unit=unit,
            pos=pos or (r.position if r else None),
            height=r.height if r else None,
            weight=r.weight if r else None,
        )

    out: list[PartialPlayer] = []
    for unit in ("offense", "defense"):
        ids = str(row.get(f"part_{unit}_players") or "").split(";")
        pos = str(row.get(f"part_{unit}_positions") or "").split(";")
        if ids == [""]:
            continue
        charted = pos if len(pos) == len(ids) else [None] * len(ids)
        out += [one(i, unit, q) for i, q in zip(ids, charted, strict=True)]
    if out:
        return out
    named = dict.fromkeys(
        pid for k, pid in row.items() if k.endswith("_player_id") and pid and "fantasy" not in k
    )
    # The role decides the side; the roster (which a trade can make wrong) breaks ties.
    attackers = set(_ids(row, *OFFENSE_ROLES))
    tacklers = set(_ids(row, *TACKLERS))
    defenders = set(_ids(row, *DEFENSE_ROLES)) | (set() if p.interception else tacklers)
    attackers |= tacklers if p.interception else set()
    for pid in map(str, named):
        r = roster.get(pid)
        if pid in attackers or pid in defenders:
            mine = pid in attackers
        else:
            mine = r is not None and r.franchise == p.posteam
        out.append(one(pid, "offense" if mine else "defense", None))
    return out


def _end(row: Row, p: Play, x: float | None, lane: Lane | None) -> PartialBeat:
    """How the ball carrier's run ends: a touchdown (or a good two-point try: into the end
    zone, though the record has no touchdown), out of bounds, or a tackle."""
    at = Spot(x=x, lane=lane)
    if p.touchdown or _good(p):
        return PartialBeat(kind="touchdown", at=at)
    if p.out_of_bounds:
        return PartialBeat(kind="outOfBounds", at=at)
    return PartialBeat(kind="tackle", who=_ids(row, *TACKLERS), at=at)


def _good(p: Play) -> bool:
    """A two-point try that scored (the record flags no catch or touchdown on one)."""
    return p.two_point_conv_result == "success"


def _concept(row: Row, p: Play) -> str | None:
    if p.play_type in AT_POSTS:
        return AT_POSTS[p.play_type]
    if p.play_type in ("punt", "kickoff"):
        return p.play_type
    if p.qb_kneel:
        return "kneel"
    if p.qb_spike:
        return "spike"
    return next((c for k, c in CONCEPTS if row.get(k)), None)


def _kick(row: Row, p: Play) -> tuple[KickResult, Lane | None] | None:
    """How a kick at the posts went, and to which side, from the kicker's view; None when
    it was blocked or never got off."""
    result = p.field_goal_result or p.extra_point_result
    if result in ("made", "good"):
        return "good", None
    if result not in ("missed", "failed"):
        return None
    side: Lane | None = (
        "left" if row.get("fb_wide_left") or row.get("fb_left_upright")
        else "right" if row.get("fb_wide_right") or row.get("fb_right_upright")
        else None
    )  # fmt: skip
    if row.get("fb_left_upright") or row.get("fb_right_upright"):
        return "upright", side
    if row.get("fb_crossbar"):
        return "crossbar", None
    if row.get("fb_short"):
        return "short", None
    return "wide", side


def _flagged_kick(row: Row, p: Play) -> tuple[KickResult, Lane | None] | None:
    """A kick at the posts wiped out by a foul (no play), which the record gives no result:
    wide to the side it names, else good (the try is kicked again: its result is the
    story's). None for any other."""
    if p.play_type not in AT_POSTS or not p.penalty or row.get("blocked_player_id"):
        return None
    if p.field_goal_result or p.extra_point_result:
        return None
    if row.get("fb_wide_left"):
        return "wide", "left"
    if row.get("fb_wide_right"):
        return "wide", "right"
    return "good", None


def _unreturned(row: Row, p: Play) -> DeadHow | Literal["fairCatch"] | None:
    """How a punt nobody returned ended; None when it was returned (or blocked)."""
    if row.get("punt_blocked"):
        return None
    if row.get("punt_fair_catch"):
        return "fairCatch"
    if row.get("punt_downed"):
        return "downed"
    if row.get("punt_out_of_bounds"):
        return "outOfBounds"
    if p.touchback:
        return "touchback"
    return None


Loose = Literal["recovered", "outOfBounds", "lost", "returned"]


def _in_end_zone(row: Row, p: Play) -> bool:
    """A fumble that came out short of the goal ahead and ended past it, in the end zone: out
    of it, a touchback (the defense's ball), or fallen on there by the side going that way,
    a touchdown (a run, a catch, or the kicking team on a punt). Its spot is the goal line
    (`partial`)."""
    if p.play_type not in ("run", "pass", "punt") or p.interception:
        return False
    lost = bool(row.get("fumble_lost"))
    if row.get("fumble_out_of_bounds"):
        return bool(lost and p.touchback and p.play_type != "punt")
    moved = abs(float(row.get("fumble_recovery_1_yards") or 0))
    return bool(p.touchdown and moved <= MOVED and lost == (p.play_type == "punt"))


def _fumbled_snap(row: Row, p: Play) -> bool:
    """A snap that never became a play (the record's `aborted_play`, a run): off the hands of
    whoever took it, nobody forcing it, and fallen on near where it came loose (by the
    defense, or his own side: one of them may pick it up and run on, `partial`), or picked
    up by the defense and run back (to a tackle or a touchdown), or out: of the back of his
    end zone for a safety, or over a sideline. Whether it was the quarterback's snap (and
    not a handoff gone wrong) needs positions: `partial` decides."""
    fell = _ids(row, "fumble_recovery_1")
    moved = abs(float(row.get("fumble_recovery_1_yards") or 0))
    theirs = row.get("fumble_recovery_1_team") in (None, row.get("defteam"))
    returned = (
        bool(row.get("fumble_lost")) and theirs and (moved > MOVED or row.get("return_touchdown"))
    )
    return bool(
        p.play_type == "run"
        and row.get("aborted_play")
        and p.fumble
        and not row.get("forced_fumble_player_1_player_id")
        and not _second(row)
        and (
            (row.get("fumble_out_of_bounds") and not fell)
            or (
                fell
                and not row.get("fumble_out_of_bounds")
                and ((moved <= MOVED and not p.touchdown) or returned)
            )
        )
    )


def _muffed(row: Row, p: Play) -> bool:
    """A punt off the returner's hands as it comes down: he fumbled it, nobody forced it, it
    was not fair caught, and either nothing came after but the scramble for it, or the
    record says he muffed it and he picked it up himself and ran on (`_picked_up`), or
    someone fell on it and was touched down there (`_touched_down`)."""
    returner = _ids(row, "punt_returner")
    return bool(
        p.play_type == "punt"
        and returner
        and _ids(row, "fumbled_1") == returner
        and not row.get("forced_fumble_player_1_player_id")
        and not row.get("punt_fair_catch")
        and (
            (not float(row.get("return_yards") or 0) and not _ids(row, *TACKLERS))
            or _picked_up(row)
            or _touched_down(row)
        )
    )


def _touched_down(row: Row) -> bool:
    """A muff (the record's text says so) fallen on, by the kicking team or the returner's,
    and the man on it touched down where he lay: the record names a tackler, but the recovery
    went nowhere. One fallen on in the end zone is `_muffed`'s too (nothing after it but the
    scramble): `_in_end_zone`."""
    kicking = row.get("posteam")  # on a punt, the punting team
    return bool(
        row.get("fb_muff")
        and row.get("fumble_recovery_1_team")
        and (row.get("fumble_recovery_1_team") == kicking) == bool(row.get("fumble_lost"))
        and abs(float(row.get("fumble_recovery_1_yards") or 0)) <= MOVED
        and not row.get("touchdown")
        and not row.get("fumble_out_of_bounds")
    )


def _picked_up(row: Row) -> bool:
    """A muff (the record's text says so) its returner picked up himself and ran back (return
    yards, a tackler, or out of bounds): the return's end follows the fumble. One the
    kicking team got, or that went out of bounds loose, waits."""
    return bool(
        row.get("fb_muff")
        and (
            float(row.get("return_yards") or 0) or _ids(row, *TACKLERS) or row.get("out_of_bounds")
        )
        and not row.get("fumble_lost")
        and not row.get("fumble_out_of_bounds")
        and _ids(row, "fumble_recovery_1") == _ids(row, "punt_returner")
    )


def _loose(row: Row, p: Play) -> Loose | None:
    """A fumble by whoever had the ball (the runner, the catch, the sacked passer), fallen on
    where it came to rest by the offense or the defense (`lost`), out of bounds, or picked up
    by the defense and run back (`returned`, to a tackle or a touchdown): how it ended; None
    for any other (a second fumble, one before a lateral, the offense running on with it, a
    muff...); after one lateral, the lateral man's.
    On a kick, a returner's fumble forced on his return, or a punt muffed (`_muffed`), `lost`
    to the kicking team; a muff picked up and run on waits. After an interception, the man
    who picked it off fumbled his return (`lost` back to the offense). One that ended in the
    end zone ahead (`_in_end_zone`) is fallen on there, or out of it."""
    if _fumbled_snap(row, p):
        if row.get("fumble_out_of_bounds"):
            return "outOfBounds"
        moved = abs(float(row.get("fumble_recovery_1_yards") or 0))
        if row.get("fumble_lost") and (moved > MOVED or row.get("return_touchdown")):
            return "returned"
        return "lost" if row.get("fumble_lost") else "recovered"
    kick = p.play_type in ("punt", "kickoff")
    returner = _ids(row, "punt_returner" if p.play_type == "punt" else "kickoff_returner")
    forced = bool(row.get("forced_fumble_player_1_player_id"))
    fielded = (
        _unreturned(row, p) is None
        if p.play_type == "punt"
        else not (row.get("kickoff_fair_catch") or p.touchback or row.get("kickoff_out_of_bounds"))
    )
    muffed = _muffed(row, p)
    holder = (
        (returner if (forced and fielded) or muffed else []) if kick
        else _ids(row, "interception") if p.interception
        else _ids(row, "lateral_receiver", "lateral_rusher") if _pitched(row, p) is not None
        else _ids(row, "passer") if p.sack
        else _ids(row, "receiver") if p.complete_pass
        else _ids(row, "rusher") if p.play_type == "run"
        else []
    )  # fmt: skip
    lost, scored = bool(row.get("fumble_lost")), bool(row.get("return_touchdown"))
    end_zone = _in_end_zone(row, p)
    if not holder or row.get("lateral_return"):
        return None
    if p.touchdown and not (lost and scored and not kick) and not end_zone:
        return None
    if row.get("fumbled_2_player_id") or row.get("fumble_recovery_2_player_id"):
        return None
    if _ids(row, "fumbled_1") != holder:
        return None
    if row.get("fumble_out_of_bounds"):  # driven out with it, or a sacked passer's rolling out
        return "outOfBounds" if end_zone or not lost else None
    moved = abs(float(row.get("fumble_recovery_1_yards") or 0))
    if not _ids(row, "fumble_recovery_1"):
        return None
    if muffed and (scored or moved > MOVED) and not end_zone:
        return None
    if lost and (scored or moved > MOVED) and not end_zone:
        # The other side from the man who had it: on a punt or a pick, the record's offense.
        other = row.get("posteam" if p.interception or p.play_type == "punt" else "defteam")
        theirs = row.get("fumble_recovery_1_team") in (None, other)
        return "returned" if theirs else None
    # A scramble for it of a step or three is in the record's spot: fallen on there.
    if moved > MOVED:
        return None
    return "lost" if lost else "recovered"


def _lateral(row: Row) -> bool:
    """A lateral, as the record flags one. On an aborted snap its `lateral_recovery` is the
    snap fallen on, not a lateral."""
    return any(
        row.get(k)
        for k in row
        if k.startswith("lateral_") and not (k == "lateral_recovery" and row.get("aborted_play"))
    )


def _pitched(row: Row, p: Play) -> float | None:
    """One lateral, by whoever had it on a catch, a run or a scramble, to the record's lateral
    receiver or rusher, nothing loose: where it was pitched (the first man's yards: the catch's
    air yards and his yards after it, or the run's), when the lateral man's yards take it to
    the play's (one lateral, then; more, the record cannot place). He may fumble at its end
    (`_loose`), but nobody before him. Else None."""
    if p.interception or p.play_type not in ("pass", "run"):
        return None
    gained = float(p.yards_gained or 0)
    if p.play_type == "pass":
        to, theirs = _ids(row, "lateral_receiver"), _num(row, "lateral_receiving_yards")
        air = _num(row, "air_yards")
        first = (
            None
            if air is None or not p.complete_pass
            else air + (_num(row, "yards_after_catch") or 0)
        )
        had = _ids(row, "receiver")
    else:
        to, theirs = _ids(row, "lateral_rusher"), _num(row, "lateral_rushing_yards")
        first, had = _num(row, "rushing_yards") or 0.0, _ids(row, "rusher")
    if not to or theirs is None or first is None or to == had or not had:
        return None
    if p.fumble and (_ids(row, "fumbled_1") != to or _second(row)):
        return None
    others = (k for k in row if k.startswith("lateral_") and row.get(k))
    if any(
        k.startswith(("lateral_return", "lateral_kickoff", "lateral_punt", "lateral_sack"))
        for k in others
    ):
        return None
    return first if abs(first + theirs - gained) < 0.5 else None


def _pitch(row: Row, p: Play) -> list[PartialBeat]:
    """The lateral's beat, if the down has one (`_pitched`): to whom, and from where."""
    at = _pitched(row, p)
    if at is None:
        return []
    to = _ids(row, "lateral_receiver" if p.play_type == "pass" else "lateral_rusher")
    return [PartialBeat(kind="lateral", who=to, at=Spot(x=at))]


def _direct(row: Row, p: Play, pos: Mapping[str, str | None]) -> list[str]:
    """The man a direct snap went to: an aborted run's, fumbled by its runner, who is no
    quarterback, lineman or kicker (a back, a receiver, an up-back); else nobody."""
    runner = _ids(row, "rusher")
    at = pos.get(runner[0]) if runner else None
    if p.play_type != "run" or not row.get("aborted_play") or not runner or at is None:
        return []
    fumbler = next(iter(_ids(row, "fumbled_1")), "")
    # His own fumble, or the snapper's bad snap to him that he fell on.
    snapper = pos.get(fumbler) == "LS" or GROUPS.get(str(pos.get(fumbler))) == "OL"
    if fumbler not in runner and not (snapper and _ids(row, "fumble_recovery_1") == runner):
        return []
    if at in ("QB", "K", "LS"):
        return []
    return [] if GROUPS.get(at) in ("OL", "DL") else runner


def _bobbled(row: Row, p: Play, pos: Mapping[str, str | None]) -> bool:
    """A snap that came off the quarterback's hands (his fumble, or the center's) and he
    gathered it in where it fell, nobody forcing it, then threw, handed off, kept it or was
    sacked: a `bobble`, not a fumble. A fumble after that is the record's second
    (`_after_bobble`). One he was picked off after, or anyone else fell on, waits. On a run
    the record does not name him: he is the man who fell on it (on an aborted snap, a
    center's, from the snap), not the runner it was handed to unless he kept it. `pos` is
    each man's position: the man who gathers a bad snap in is the quarterback."""
    if p.play_type == "punt":
        # The long snap off the punter's hands (his fumble, or the snapper's), gathered in.
        punter = _ids(row, "punter")
        return bool(
            p.fumble
            and punter
            and _ids(row, "fumble_recovery_1") == punter
            and row.get("fumble_recovery_1_team") in (None, row.get("posteam"))
            and (
                _ids(row, "fumbled_1") == punter
                or pos.get(next(iter(_ids(row, "fumbled_1")), "")) == "LS"
            )
            and not row.get("forced_fumble_player_1_player_id")
            and not _second(row)
            and not row.get("fumble_lost")
        )
    run = p.play_type == "run" and not p.qb_scramble
    taker = (
        _ids(row, "passer") if p.play_type == "pass"
        else _ids(row, "fumble_recovery_1") if run
        else []
    )  # fmt: skip
    fumbler = _ids(row, "fumbled_1")
    handed = _ids(row, "rusher")
    second = _second(row)
    aborted = bool(row.get("aborted_play"))
    center = bool(fumbler) and GROUPS.get(str(pos.get(fumbler[0]))) == "OL"
    first = (
        p.play_type == "pass"
        and fumbler != _ids(row, "receiver")
        # Sacked, a fumble of his own is the sack's, unless the snap was (`aborted`).
        and (not p.sack or second or fumbler != taker or aborted)
    ) or (
        run
        and bool(handed)
        and bool(taker)
        and (pos.get(taker[0]) in ("QB", None) or taker == _direct(row, p, pos))
        and (fumbler == taker or (aborted and center))
        # Kept, he ran with it after: tackled, out, or fumbling again (else, fallen on where it
        # fell, the snap is a muff: `_fumbled_snap`).
        and (
            handed != taker
            or (
                aborted and (second or bool(_ids(row, *TACKLERS)) or bool(row.get("out_of_bounds")))
            )
        )
    )
    return bool(
        p.fumble
        and taker
        and first
        and not p.interception
        and _ids(row, "fumble_recovery_1") == taker
        and row.get("fumble_recovery_1_team") in (None, row.get("posteam"))
        and abs(float(row.get("fumble_recovery_1_yards") or 0)) <= MOVED
        and (
            second
            # Stripped as he set, and he threw it after all: told as a bobble, his hitter on him.
            or (p.complete_pass and not row.get("fumble_lost") and not _lateral(row))
            or not (
                row.get("forced_fumble_player_1_player_id")
                or row.get("fumble_recovery_2_player_id")
                or row.get("fumble_lost")
                or row.get("fumble_out_of_bounds")
            )
        )
        and not _lateral(row)
    )


def _second(row: Row) -> bool:
    """The record has a second fumble (its fumbler unnamed when he was the first's too)."""
    return bool(row.get("fumbled_2_player_id") or row.get("fumble_recovery_2_player_id"))


def _after_bobble(row: Row) -> Row:
    """The record's second fumble as if it were its only one (the first was a bobble): by
    the man who gathered it in, when the record does not name him."""
    out = {k: v for k, v in row.items() if not k.startswith(("fumbled_", "fumble_recovery_"))}
    out["fumbled_1_player_id"] = row.get("fumble_recovery_1_player_id")
    for k, v in row.items():
        if k.startswith(("fumbled_2", "fumble_recovery_2")):
            out[k.replace("_2", "_1", 1)] = v
    out["aborted_play"] = None  # the snap was had: this one is no snap's
    return out


def _fumble_row(row: Row, p: Play, pos: Mapping[str, str | None]) -> Row | None:
    """The row whose fumble follows the down's end: the row itself, or after a bobble its
    second fumble (None when it had none)."""
    if not p.fumble:
        return None
    if not _bobbled(row, p, pos):
        return row
    return _after_bobble(row) if _second(row) else None


def _ids_by(row: Row, team: str | None, *roles: str) -> list[str]:
    """The ids in these roles the record puts on `team`'s side (any, when it does not say)."""
    return [
        str(row[f"{r}_player_id"])
        for r in roles
        if row.get(f"{r}_player_id") and row.get(f"{r}_team") in (None, team)
    ]


Blocking = Literal["fallen", "returned", "kept", "safety"]


def _blocked(row: Row, p: Play) -> Blocking | None:
    """A kick blocked (at the posts, or a punt) by the man the record names, and how it
    ended: fallen on by the blocking side (`fallen`), picked up and run by it (`returned`,
    to a tackle by the kicking side, out of bounds or a touchdown) or by the kicking side
    (`kept`, the other way), or a punt rolled out of the end zone (`safety`). The record
    never says who picked it up: the side is the tacklers' (the other one) or the
    touchdown's. None when it was not, or ended otherwise (a fumble after it)."""
    at_posts = p.play_type in AT_POSTS
    blocked = (p.play_type == "punt" and row.get("punt_blocked")) or (
        at_posts and "blocked" in (p.field_goal_result, p.extra_point_result)
    )
    if not blocked or not _ids(row, "blocked") or p.fumble:
        return None
    if row.get("safety"):
        return "safety" if p.play_type == "punt" else None
    kicking, blocking = row.get("posteam"), row.get("defteam")
    if p.touchdown:
        scored = row.get("td_team")
        return "returned" if scored == blocking else "kept" if scored == kicking else None
    if _ids_by(row, kicking, *TACKLERS) and not _ids_by(row, blocking, *TACKLERS):
        return "returned"
    if _ids_by(row, blocking, *TACKLERS):
        return "kept"
    return "fallen"


def following(rows: Sequence[Row]) -> list[Row | None]:
    """Each row's next down: the next row a down starts from (a snap or a kick from a line
    of scrimmage), in the same game and half (or overtime); None after the last."""
    out: list[Row | None] = [None] * len(rows)
    nxt: Row | None = None

    def half(r: Row) -> tuple[object, int]:
        q = int(float(r.get("qtr") or 0))
        return r.get("game_id"), 0 if q <= 2 else 1 if q <= 4 else q

    for i in range(len(rows) - 1, -1, -1):
        out[i] = nxt if nxt is not None and half(nxt) == half(rows[i]) else None
        r = rows[i]
        if r.get("play_type") in SNAP_TYPES | KICKS and r.get("yardline_100") is not None:
            nxt = r
    return out


def _next_x(row: Row, after: Row | None) -> float | None:
    """Where the next down starts, in this play's yards from its line of scrimmage (its
    offense's way): the end of a play the record cannot place (outcome first). None when
    there is none from a line (a try or a kickoff after a score) or the teams do not fit."""
    if after is None or after.get("play_type") in ("kickoff", "extra_point"):
        return None
    if after.get("two_point_attempt") or row.get("yardline_100") is None:
        return None
    here, there = float(row["yardline_100"]), float(after["yardline_100"])
    if after.get("posteam") == row.get("posteam"):
        return here - there
    if after.get("posteam") == row.get("defteam"):
        return here - (100.0 - there)
    return None


LATERALS = (
    "lateral_receiver", "lateral_rusher", "lateral_kickoff_returner", "lateral_punt_returner",
    "lateral_interception", "lateral_sack",
)  # fmt: skip
PRE_CHAIN = ("fumble", "fumbled_", "forced_fumble", "lateral_", "td_", *TACKLERS)


def _chain(
    row: Row, p: Play, units: Mapping[str, Unit], after: Row | None
) -> tuple[Row, list[PartialBeat]] | None:
    """A down that went on after its first man was hit or pitched it (fumbles, laterals, more
    hits), told from the record's fields alone, outcome first: the first man with it (the
    catch, the pick, the return, the sacked passer, the run), then each fumble's man hit (by
    its forcer, in turn; none: he stumbled) and the man who fell on it, a lateral to whoever
    fumbled next (or to the record's lateral man, or the man who scored), and the end: the
    touchdown, out of bounds (the next down's spot), fallen on, or a tackle by the record's
    other tacklers where the next down starts. Middle spots are soft: a recovery runs its
    yards from the hit. Returns the down up to the first hit or pitch, as a row `partial`
    draws, and the chain's beats; None for a snap gone wrong, or nothing to chain."""
    if p.play_type not in ("pass", "run", "punt", "kickoff") or row.get("aborted_play"):
        return None
    kick = p.play_type in ("punt", "kickoff")
    receiving = row.get("posteam") if p.play_type == "kickoff" else row.get("defteam")
    offense = row.get("defteam") if p.play_type == "kickoff" else row.get("posteam")
    teams: dict[str, str] = {}
    for k, v in row.items():
        if k.endswith("_player_id") and v and row.get(k.replace("_player_id", "_team")):
            teams[str(v)] = str(row[k.replace("_player_id", "_team")])

    def side(who: str) -> Unit | None:
        if who in units:
            return units[who]
        code = teams.get(who)
        return None if code is None else "offense" if code == offense else "defense"

    first = (
        _ids(row, "punt_returner" if p.play_type == "punt" else "kickoff_returner") if kick
        else _ids(row, "interception") if p.interception
        else _ids(row, "passer") if p.sack
        else _ids(row, "receiver") if p.complete_pass
        else _ids(row, "rusher") if p.play_type == "run" and not p.qb_scramble
        else []
    )  # fmt: skip
    if not first or (kick and _unreturned(row, p) is not None and p.play_type == "punt"):
        return None
    if p.play_type == "pass" and not (p.sack or p.complete_pass or p.interception):
        return None
    if p.complete_pass and _ids(row, "fumbled_1") == _ids(row, "passer"):
        return None  # loose in his hands before the throw (`_stripped`)
    fumbles = [
        (
            next(iter(_ids(row, f"fumbled_{k}")), None),
            next(iter(_ids(row, f"fumble_recovery_{k}")), None),
            _num(row, f"fumble_recovery_{k}_yards"),
        )
        for k in (1, 2)
        if row.get(f"fumbled_{k}_player_id") or row.get(f"fumble_recovery_{k}_player_id")
    ]
    lateral = next(iter(_ids(row, *LATERALS)), None)
    if not fumbles and not lateral:
        return None
    holder = first[0]
    if fumbles and fumbles[0][0] not in (None, holder) and lateral is None:
        return None  # the first fumble is no one this down gave it to
    muffed = (
        kick
        and bool(row.get("fb_muff"))
        and bool(fumbles)
        and fumbles[0][0] == holder
        and fumbles[0][1] == holder
    )
    if (
        kick
        and row.get("fb_muff")
        and fumbles
        and fumbles[0][0] == holder
        and not muffed
        and not row.get("forced_fumble_player_1_player_id")
    ):
        return None  # a muff another man fell on is a muff (`_muffed`), not a stumble
    if muffed:
        fumbles = fumbles[1:]
    forcers = _ids(row, "forced_fumble_player_1", "forced_fumble_player_2")
    scorer = next(iter(_ids(row, "td")), None) if p.touchdown else None

    seq: list[tuple[str, str | None, float | None]] = []  # (kind, who, yards)
    had = [holder]
    used_lateral = False
    for i, (fumbler, fell, yards) in enumerate(fumbles):
        man = fumbler or holder
        if man != holder:
            seq.append(("lateral", man, None))
            used_lateral |= man == lateral
            holder = man
            had.append(man)
        forcer = forcers[i] if i < len(forcers) else None
        if forcer is not None and side(forcer) == side(holder):
            forcer = None
        seq.append(("hit", forcer, None))
        if fell is None:
            seq.append(("out", None, None))
            holder = ""
            break
        seq.append(("fumble", fell, yards))
        holder = fell
        had.append(fell)
    if holder and lateral and not used_lateral and lateral not in had:
        seq.append(("lateral", lateral, None))
        holder = lateral
    if holder and scorer and scorer != holder:
        seq.append(("lateral", scorer, None))
        holder = scorer
    if seq[0][0] == "fumble":
        return None
    # The end.
    gone = {w for k, w, _ in seq if k == "hit" and w}
    end_x = _next_x(row, after) if not float(row.get("penalty_yards") or 0) else None
    if end_x is not None and p.play_type == "kickoff":
        end_x = -end_x  # the call's frame is the kicking team's
    if holder:
        if scorer:
            seq.append(("touchdown", None, None))
        elif row.get("out_of_bounds"):
            seq.append(("outOfBounds", None, None))
        else:
            them = [w for w in _ids(row, *TACKLERS) if w not in gone and side(w) != side(holder)]
            fell_on = seq[-1][0] == "fumble" and abs(seq[-1][2] or 0.0) <= MOVED
            if them or not fell_on:
                seq.append(("tackle", ",".join(them), None))

    # Spots: soft, from the yards, but the last, where the next down starts.
    gained = float(p.yards_gained or 0)
    air = _num(row, "air_yards")
    if kick:
        out = float(p.kick_distance) if p.kick_distance is not None else 40.0
        back = float(p.return_yards or 0)
        lead = max(0.0, back / 2) if seq[0][0] == "lateral" else max(back, 4.0)
        x0 = out - lead
    elif p.interception:
        x0 = air if air is not None else 10.0
    elif p.sack:
        x0 = min(gained, -6.0)
    elif p.play_type == "pass":
        x0 = _num(row, "receiving_yards") or gained
    else:
        x0 = _num(row, "rushing_yards") or gained
    beats: list[PartialBeat] = []
    x = x0
    had_it = first[0]
    for k, who, yards in seq:
        way = 1.0 if side(who or "") == "offense" else -1.0
        if k == "lateral":
            had_it = str(who)
            beats.append(PartialBeat(kind="lateral", who=[str(who)]))
        elif k == "hit":
            beats.append(PartialBeat(kind="tackle", who=[who] if who else [], at=Spot(x=x)))
        elif k == "out":
            beats.append(PartialBeat(kind="fumble", how="outOfBounds", at=Spot(x=end_x)))
        elif k == "fumble":
            lost = side(str(who)) != side(had_it)
            beats.append(PartialBeat(kind="fumble", who=[str(who)], how="lost" if lost else None))
            x = x + way * float(yards or 0)
            had_it = str(who)
        elif k == "tackle":
            them = [w for w in (who or "").split(",") if w]
            beats.append(PartialBeat(kind="tackle", who=them, at=Spot(x=end_x)))
        else:
            ends = "touchdown" if k == "touchdown" else "outOfBounds"
            beats.append(PartialBeat(kind=ends, at=Spot(x=end_x)))
    if beats and beats[0].kind == "tackle":  # the first hit is the down's own end
        hit = beats.pop(0)
        if p.sack:
            hit = None
    else:
        hit = PartialBeat(kind="tackle", who=[], at=Spot(x=x0))  # where he pitched it
    # The down up to the hit, as a row with none of what came after.
    pre = {k: v for k, v in row.items() if not k.startswith(PRE_CHAIN)}
    pre.update(
        fumble=0, fumble_lost=0, touchdown=0, return_touchdown=0, out_of_bounds=0, safety=0,
        fb_muff=0, fumble_out_of_bounds=0, fumble_forced=0, fumble_not_forced=0,
    )  # fmt: skip
    if hit is not None and hit.who:
        pre["solo_tackle_1_player_id"] = hit.who[0]
        pre["solo_tackle_1_team"] = teams.get(hit.who[0])
    if muffed:
        pre.update(
            fb_muff=1, fumble=1, fumbled_1_player_id=first[0], fumble_recovery_1_player_id=first[0],
            fumble_recovery_1_team=receiving, fumbled_1_team=receiving,
        )  # fmt: skip
    if kick:
        pre["return_yards"] = out - x0
    elif p.interception:
        pre["return_yards"] = (air or 0.0) - x0
    elif p.sack:
        pre["yards_gained"] = x0
    elif p.play_type == "pass":
        pre.update(yards_gained=x0, receiving_yards=x0, passing_yards=x0)
        if air is not None:
            pre["yards_after_catch"] = x0 - air
    else:
        pre.update(yards_gained=x0, rushing_yards=x0)
    return pre, beats


def _skip(row: Row, p: Play, pos: Mapping[str, str | None]) -> Skip | None:
    at_posts = p.play_type in AT_POSTS
    if _blocked(row, p):
        return None
    if p.play_type == "punt" and row.get("punt_blocked"):
        return Skip("blocked kick")
    if p.play_type == "kickoff" and p.play_type_nfl != "KICK_OFF":
        return Skip("free kick")
    short = p.kick_distance is not None and p.kick_distance < SHORT_KICK
    if p.play_type == "kickoff" and row.get("own_kickoff_recovery") and not short:
        return Skip("kick recovered")  # a deep kick the kicking team got back: later
    if at_posts and _kick(row, p) is None and _flagged_kick(row, p) is None:
        return Skip(
            "blocked kick"
            if "blocked" in (p.field_goal_result, p.extra_point_result)
            else "aborted kick"
        )
    if (
        row.get("aborted_play")
        and p.fumble
        and not (_fumbled_snap(row, p) or _bobbled(row, p, pos))
    ):
        return Skip("fumble lost" if row.get("fumble_lost") else "fumble")  # a snap: not a hit
    loose = _fumble_row(row, p, pos)
    if loose is not None and _loose(loose, p) is None:
        return Skip("fumble lost" if row.get("fumble_lost") else "fumble")
    if _lateral(row) and not _fumbled_snap(row, p) and _pitched(row, p) is None:
        return Skip("lateral")
    return None


def partial(
    row: Row, roster: Mapping[str, RosterEntry], after: Row | None = None
) -> PartialCall | Skip | None:
    """The facts of one source row (cleaned, capture.py); `roster` by person id; `after`
    the next down's row (`following`), whose spot ends a play the row cannot place."""
    p = transform.play(row, 0)
    if p.play_type not in SNAP_TYPES and p.play_type not in KICKS:
        return None
    if p.play_type == "no_play" and not (p.penalty and p.play_type_nfl == "PENALTY"):
        return None  # a timeout or a comment
    team = players(row, p, roster)
    pos = {pl.person: pl.pos for pl in team}
    if skip := _skip(row, p, pos):
        flip: dict[Unit, Unit] = {"offense": "defense", "defense": "offense"}
        units = {pl.person: flip[pl.unit] if p.play_type == "kickoff" else pl.unit for pl in team}
        chained = _chain(row, p, units, after)
        if chained is None:
            return skip
        pre, chain = chained
        down = partial(pre, roster, after)
        if not isinstance(down, PartialCall):
            return skip
        return down.model_copy(update={"chain": chain, "length": _length(p)})
    gained = float(p.yards_gained) if p.yards_gained is not None else None
    pass_lane, run_lane = _lane(p.pass_location), _lane(p.run_location)
    kickoff = p.play_type == "kickoff"
    if kickoff:  # the record's offense receives: the kicking team is the call's
        flip: dict[Unit, Unit] = {"offense": "defense", "defense": "offense"}
        team = [x.model_copy(update={"unit": flip[x.unit]}) for x in team]
    beats: list[PartialBeat] = []
    picked: PartialBeat | None = None  # a muff picked up: the end of its return
    dropback: bool | None = None
    wiped = False
    rusher = _ids(row, "rusher")
    bobbled = _bobbled(row, p, pos)
    fouler = _ids(row, "penalty")
    foul = (p.penalty_type or "foul").lower()

    if p.play_type == "no_play":
        if p.penalty_type in PRE_SNAP:
            beats.append(PartialBeat(kind="foul", who=fouler, foul=foul, dead=True))
        else:
            wiped = True
            beats.append(PartialBeat(kind="foul", who=fouler, foul=foul, dead=False))
    elif block := _blocked(row, p):  # off the blocker's hands, and loose
        # A punt is kicked, then blocked; at the posts the block stands in for the attempt.
        if p.play_type == "punt":
            beats.append(PartialBeat(kind="punt", who=_ids(row, "punter")))
        beats.append(PartialBeat(kind="blocked", who=_ids(row, "blocked")))
        kicking, blocking = row.get("posteam"), row.get("defteam")
        own_goal = -(100.0 - float(p.yardline_100)) if p.yardline_100 is not None else None
        if block == "safety":  # rolled out of the kicking side's end zone
            past = Spot(x=own_goal) if own_goal is not None else None
            beats.append(PartialBeat(kind="fumble", how="outOfBounds", at=past))
        elif block == "fallen":
            beats.append(PartialBeat(kind="fumble", how="lost"))
        else:
            # Picked up and run, to where the next down starts (the record has no spot).
            lost = block == "returned"
            beats.append(PartialBeat(kind="fumble", how="lost" if lost else None))
            chasing = kicking if lost else blocking
            if p.touchdown:
                goal = own_goal if lost else p.yardline_100
                beats.append(PartialBeat(kind="touchdown", at=Spot(x=goal)))
            else:
                out = bool(row.get("out_of_bounds"))
                beats.append(
                    PartialBeat(
                        kind="outOfBounds" if out else "tackle",
                        who=[] if out else _ids_by(row, chasing, *TACKLERS),
                        at=Spot(x=_next_x(row, after)),
                    )
                )
    elif p.play_type in AT_POSTS:
        result, side = _kick(row, p) or _flagged_kick(row, p) or ("good", None)
        attempt = PartialBeat(
            kind="attempt", who=_ids(row, "kicker"), result=result, at=Spot(lane=side)
        )
        beats.append(attempt)
    elif p.play_type == "punt":
        how = _unreturned(row, p)
        out = float(p.kick_distance) if p.kick_distance is not None else None
        if bobbled:  # the long snap off his hands first, gathered in again
            beats.append(PartialBeat(kind="bobble", who=_ids(row, "punter")))
        beats.append(PartialBeat(kind="punt", who=_ids(row, "punter"), at=Spot(x=out)))
        returner = _ids(row, "punt_returner")
        if _muffed(row, p):  # off his hands: the fumble follows (below)
            beats.append(PartialBeat(kind="muff", who=returner))
            if _picked_up(row):  # and the return's end after that, back from the catch
                back = float(p.return_yards or 0)
                picked = _end(row, p, out - back if out is not None else None, None)
        elif how == "fairCatch":
            beats.append(PartialBeat(kind="fairCatch", who=returner))
        elif how is not None:
            beats.append(PartialBeat(kind="dead", how=how))
        else:  # caught and run back: the return ends `return_yards` back toward the punter
            back = float(p.return_yards or 0)
            end = out - back if out is not None else None
            scored = p.touchdown and not _in_end_zone(row, p)  # not the kicking team's
            if scored and p.yardline_100 is not None:  # to the punting team's goal line
                end = -float(100 - p.yardline_100)
            beats.append(PartialBeat(kind="fielded", who=returner))
            beats.append(_end(row, p, end, None))
    elif kickoff:
        out = float(p.kick_distance) if p.kick_distance is not None else None
        returner = _ids(row, "kickoff_returner")
        bounds = bool(row.get("kickoff_out_of_bounds"))  # the record keeps the 40, not where
        beats.append(
            PartialBeat(kind="kickoff", who=_ids(row, "kicker"), at=Spot(x=None if bounds else out))
        )
        short = out is not None and out < SHORT_KICK and not float(p.return_yards or 0)
        if row.get("kickoff_fair_catch"):
            beats.append(PartialBeat(kind="fairCatch", who=returner))
        elif short and not bounds and not p.touchback:
            # Onside: loose off the tee to where it is fallen on, by the kicking team (the
            # call's offense) or the receivers (`lost`; the record never names them).
            own = bool(row.get("own_kickoff_recovery"))
            beats.append(
                PartialBeat(
                    kind="fumble",
                    who=_ids(row, "own_kickoff_recovery") if own else [],
                    how=None if own else "lost",
                )
            )
        elif p.touchback:
            beats.append(PartialBeat(kind="dead", how="touchback", who=returner))
        elif bounds:
            beats.append(PartialBeat(kind="dead", how="outOfBounds"))
        else:  # caught and run back toward the kicker
            end = out - float(p.return_yards or 0) if out is not None else None
            if p.touchdown and p.yardline_100 is not None:  # to the kicking team's goal line
                end = -float(p.yardline_100)
            beats.append(PartialBeat(kind="fielded", who=returner))
            beats.append(_end(row, p, end, None))
    elif p.qb_kneel:
        beats.append(PartialBeat(kind="kneel", at=Spot(x=gained)))
    elif p.qb_spike:
        beats.append(PartialBeat(kind="spike"))
    elif _fumbled_snap(row, p) and not bobbled:  # off the quarterback's hands
        dropback = False
        fumbler = _ids(row, "fumbled_1")
        center = GROUPS.get(str(pos.get(fumbler[0]))) == "OL" or pos.get(fumbler[0]) == "LS"
        qbs = [pl.person for pl in team if pl.unit == "offense" and pl.pos == "QB"]
        # The quarterback took it: the record's runner, else the man who fumbled it, else
        # (the center's bad snap) the only one on the field.
        direct = _direct(row, p, pos)
        taker = (
            rusher if rusher and pos.get(rusher[0]) == "QB"
            else fumbler if pos.get(fumbler[0]) == "QB"
            else direct if direct
            else qbs if center and len(qbs) == 1
            else []
        )  # fmt: skip
        fell = _ids(row, "fumble_recovery_1")
        ran_on = bool(rusher) and rusher != taker and rusher == fell and not row.get("fumble_lost")
        if (
            not taker
            or (fumbler != taker and not center)
            or (rusher not in ([], taker) and not ran_on)
        ):
            # A handoff or pitch gone wrong, or not a quarterback's snap: later
            return Skip("fumble lost" if row.get("fumble_lost") else "fumble")
        beats.append(PartialBeat(kind="muff", who=taker))
        if ran_on:  # his own side's man picked it up and ran on: the run's end after it
            picked = _end(row, p, gained, run_lane)
    elif p.play_type == "run" and not p.qb_scramble:
        dropback = False
        if bobbled:  # the snap off his hands first, gathered in again
            beats.append(PartialBeat(kind="bobble", who=_ids(row, "fumble_recovery_1")))
        if rusher and pos.get(rusher[0]) != "QB" and rusher != _direct(row, p, pos):
            beats.append(PartialBeat(kind="handoff", who=rusher))
        beats += _pitch(row, p)
        beats.append(_end(row, p, gained, run_lane))
    elif p.sack:
        dropback = True
        sackers = _ids(row, "sack", "half_sack_1", "half_sack_2")
        if bobbled:  # the snap off his hands first, gathered in again
            beats.append(PartialBeat(kind="bobble", who=_ids(row, "passer")))
        beats.append(PartialBeat(kind="sack", who=sackers, at=Spot(x=gained)))
    elif p.qb_scramble:
        dropback = True
        beats += [PartialBeat(kind="scramble"), *_pitch(row, p), _end(row, p, gained, run_lane)]
    elif p.play_type == "pass":
        dropback = True
        air = float(p.air_yards) if p.air_yards is not None else None
        receiver = _ids(row, "receiver")
        throw_t = _num(row, "part_time_to_throw")
        if bobbled:  # the snap off his hands first, gathered in again
            beats.append(PartialBeat(kind="bobble", who=_ids(row, "passer")))
        beats.append(
            PartialBeat(kind="throw", t=throw_t, who=receiver, at=Spot(x=air, lane=pass_lane))
        )
        if p.interception:
            beats.append(PartialBeat(kind="interception", who=_ids(row, "interception")))
            back = p.return_yards or 0
            end = air - back if air is not None else None
            if p.touchdown and p.yardline_100 is not None:  # returned to the offense's goal line
                end = -float(100 - p.yardline_100)
            beats.append(_end(row, p, end, None))
        elif p.complete_pass or _good(p):
            beats.append(PartialBeat(kind="catch", who=receiver))
            beats += _pitch(row, p)
            beats.append(_end(row, p, gained, pass_lane))
        else:
            beats.append(
                PartialBeat(
                    kind="incomplete",
                    who=_ids(row, "pass_defense_1", "pass_defense_2"),
                    at=Spot(x=air, lane=pass_lane),
                )
            )
    else:
        return Skip(f"unknown {p.play_type}")
    loose = _fumble_row(row, p, pos)
    if loose is not None:  # fallen on, or out (`_skip`): hit and down where it came out,
        # then loose (after a bobble, the record's second fumble).
        # Out of bounds, he was driven out and it came loose going; else he went down.
        how = _loose(loose, p)
        end = beats[-1]
        if how == "outOfBounds" and end.kind == "tackle":
            beats[-1] = end.model_copy(update={"kind": "outOfBounds", "who": []})
        elif how != "outOfBounds" and end.kind in ("outOfBounds", "touchdown"):
            # A touchdown here is the defense's, on the return: he went down where it came out.
            gained = float(row.get("yards_gained") or 0)
            at = (
                end.at
                if end.kind == "outOfBounds" or p.play_type == "punt"
                else Spot(x=gained, lane=end.at.lane if end.at else None)
            )
            beats[-1] = end.model_copy(update={"kind": "tackle", "who": [], "at": at})
        # The hit's tacklers are the defense's (on a kick, the kicking team's); on a return,
        # the offense's stop the return.
        defense, offense = row.get("defteam"), row.get("posteam")
        if p.play_type == "punt" or p.interception:
            defense, offense = offense, defense
        if beats[-1].kind == "tackle":
            forced = _ids(row, "forced_fumble_player_1", "forced_fumble_player_2")
            hit = list(dict.fromkeys([*forced, *_ids_by(row, defense, *TACKLERS)]))
            beats[-1] = beats[-1].model_copy(update={"who": hit})
        # Ended in the end zone ahead: past the goal line, its spot.
        goal = p.yardline_100 if _in_end_zone(loose, p) else None
        if how == "outOfBounds" and _fumbled_snap(loose, p) and p.yardline_100 is not None:
            # Out of the back of his own end zone (a safety), or over a sideline where the
            # next down starts (outcome first: complete.py tells the two apart).
            goal = -(100 - p.yardline_100) if row.get("safety") else _next_x(row, after)
        past = Spot(x=float(goal)) if goal is not None else None
        beats.append(
            PartialBeat(kind="fumble", how="outOfBounds", at=past)
            if how == "outOfBounds"
            else PartialBeat(
                kind="fumble",
                who=_ids(loose, "fumble_recovery_1"),
                how="lost" if how in ("lost", "returned") else None,
                at=past,
            )
        )
        if picked is not None:
            beats.append(picked)
        if how == "returned":  # back toward the offense's goal, from where it came out (a
            # punt's, on toward the receivers' goal: the kicking team's)
            hit_x = beats[-2].at.x if beats[-2].at and beats[-2].at.x is not None else 0.0
            way = 1.0 if p.play_type == "punt" else -1.0
            back = float(loose.get("fumble_recovery_1_yards") or 0)
            if row.get("return_touchdown") and p.yardline_100 is not None:
                goal_x = float(p.yardline_100) if way > 0 else -float(100 - p.yardline_100)
                beats.append(PartialBeat(kind="touchdown", at=Spot(x=goal_x)))
            else:
                beats.append(
                    PartialBeat(
                        kind="outOfBounds" if row.get("out_of_bounds") else "tackle",
                        who=[] if row.get("out_of_bounds") else _ids_by(row, offense, *TACKLERS),
                        at=Spot(x=hit_x + way * back),
                    )
                )
    pitched = next((b for b in beats if b.kind == "lateral"), None)
    if pitched and p.play_type == "pass" and any(pos.get(w) == "QB" for w in pitched.who):
        return Skip("lateral")  # back to the passer after a catch: later
    if p.penalty and p.play_type != "no_play":
        beats.append(PartialBeat(kind="foul", who=fouler, foul=foul, dead=False))

    charted = any(k.startswith("ftn_") for k in row)
    hit = _ids(row, "qb_hit_1", "qb_hit_2")
    if bobbled and p.play_type == "pass":  # a strip told as a bobble: his hitter is on him
        hit = list(dict.fromkeys([*hit, *_ids(row, "forced_fumble_player_1")]))
    # A kickoff's yardline_100 is the receiving team's: the ball is that far from the
    # kicking team's goal.
    yardline = (
        None if p.yardline_100 is None
        else int(p.yardline_100) if kickoff
        else 100 - p.yardline_100
    )  # fmt: skip

    def flag(key: str) -> bool | None:
        return bool(row[key]) if charted and key in row else None

    return PartialCall(
        id=str(p.play_id),
        down=p.down,
        distance=p.ydstogo,
        yardline=yardline,
        hash=HASHES.get(str(row.get("ftn_starting_hash"))),
        look=look(row, p),
        players=team,
        concept=_concept(row, p),
        dropback=dropback,
        gap=p.run_gap if p.run_gap in ("end", "tackle", "guard") and not dropback else None,
        route=(row.get("part_route") or None) if dropback else None,
        pressure=bool(row["part_was_pressure"])
        if dropback and "part_was_pressure" in row
        else None,
        qb_hit=hit,
        out_of_pocket=flag("ftn_qb_out_of_pocket") if dropback else None,
        throwaway=flag("ftn_throw_away") if dropback else None,
        drop=flag("ftn_drop") if dropback else None,
        contested=flag("ftn_contested_ball") if dropback else None,
        created=flag("ftn_created_reception") if dropback else None,
        beats=beats,
        two_point=bool(p.two_point_conv_result) or p.play_type_nfl == "PAT2",
        length=None if wiped or (p.play_type == "no_play") else _length(p),
        wiped=wiped,
        snapped=next(iter(_direct(row, p, pos)), None),
    )
