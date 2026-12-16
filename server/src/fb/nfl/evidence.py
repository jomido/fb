"""A source row to a PartialCall: what the record says about one down. Pure.

Scrimmage downs become PartialCalls: runs, passes (with sacks and
scrambles), kneels, spikes, two-point tries and no-play fouls; so do kicks at
the posts (field goals and extra points), with how they missed from the
description's keywords (capture.py flags), and punts: nobody returned (fair
caught, downed, out of bounds, touchbacks: the record's `kick_distance` is
where) or returned (`return_yards` back from there); and kickoffs, drawn from the
kicking team's side (the record's posteam receives): fair caught, touchbacks, out of
bounds, or returned. A fumble fallen on where it came to rest, by either side (`lost` to
the defense), or out of bounds, follows its down's end; a kick blocked and fallen on is
a block, then that fumble. Free kicks, blocked kicks run back, scored or ending in a
safety, other fumbles and laterals are `Skip`s with a
reason (plans/current.md: later), and rows that are not plays at all (timeouts, quarter
ends) are None.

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

from collections.abc import Mapping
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


def _fumbled_snap(row: Row, p: Play) -> bool:
    """A snap that never became a play (the record's `aborted_play`, a run): off the hands of
    whoever took it, nobody forcing it, fallen on near where it came loose (one rolling out
    of bounds, from the middle of the field, waits).
    Whether it was the quarterback's snap (and not a handoff gone wrong) needs positions:
    `partial` decides."""
    return bool(
        p.play_type == "run"
        and row.get("aborted_play")
        and p.fumble
        and not p.touchdown
        and not row.get("forced_fumble_player_1_player_id")
        and not row.get("fumbled_2_player_id")
        and not row.get("fumble_recovery_2_player_id")
        and not row.get("fumble_out_of_bounds")
        and _ids(row, "fumble_recovery_1")
        and abs(float(row.get("fumble_recovery_1_yards") or 0)) <= MOVED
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
    went nowhere. One it scored waits."""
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
    for any other (a second fumble, a lateral, the offense running on with it, a muff...).
    On a kick, a returner's fumble forced on his return, or a punt muffed (`_muffed`), `lost`
    to the kicking team; a muff picked up and run on waits."""
    if _fumbled_snap(row, p):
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
        else _ids(row, "passer") if p.sack
        else _ids(row, "receiver") if p.complete_pass
        else _ids(row, "rusher") if p.play_type == "run"
        else []
    )  # fmt: skip
    lost, scored = bool(row.get("fumble_lost")), bool(row.get("return_touchdown"))
    if p.interception or not holder or row.get("lateral_return"):
        return None
    if p.touchdown and not (lost and scored and not kick):
        return None
    if row.get("fumbled_2_player_id") or row.get("fumble_recovery_2_player_id"):
        return None
    if _ids(row, "fumbled_1") != holder:
        return None
    if row.get("fumble_out_of_bounds"):  # driven out with it, or a sacked passer's rolling out
        return None if lost else "outOfBounds"
    moved = abs(float(row.get("fumble_recovery_1_yards") or 0))
    if not _ids(row, "fumble_recovery_1"):
        return None
    if muffed and (scored or moved > MOVED):
        return None
    if lost and (scored or moved > MOVED):
        theirs = row.get("fumble_recovery_1_team") in (None, row.get("defteam"))
        return "returned" if theirs else None
    # A scramble for it of a step or three is in the record's spot: fallen on there.
    if moved > MOVED:
        return None
    return "lost" if lost else "recovered"


def _bobbled(row: Row, p: Play) -> bool:
    """A snap that came off the quarterback's hands (his fumble, or on a pass the center's)
    and he gathered it in where it fell, nobody forcing it, then threw or handed off: a
    `bobble`, not a fumble. One he was sacked or picked off after, or anyone else fell on,
    waits. On a run the record does not name him: he is the man who fumbled it and fell on
    it, not the runner it was handed to."""
    passer = _ids(row, "passer")
    run = p.play_type == "run" and not p.qb_scramble
    taker = passer if p.play_type == "pass" else _ids(row, "fumbled_1") if run else []
    handed = _ids(row, "rusher")
    return bool(
        p.fumble
        and taker
        and (p.play_type == "pass" or (handed and handed != taker))
        and not p.sack
        and not p.interception
        and not row.get("forced_fumble_player_1_player_id")
        and not row.get("fumbled_2_player_id")
        and not row.get("fumble_recovery_2_player_id")
        and not row.get("fumble_lost")
        and not row.get("fumble_out_of_bounds")
        and _ids(row, "fumble_recovery_1") == taker
        and _ids(row, "fumbled_1") != _ids(row, "receiver")
        and abs(float(row.get("fumble_recovery_1_yards") or 0)) <= MOVED
        and not any(row.get(k) for k in row if k.startswith("lateral_"))
    )


def _ids_by(row: Row, team: str | None, *roles: str) -> list[str]:
    """The ids in these roles the record puts on `team`'s side (any, when it does not say)."""
    return [
        str(row[f"{r}_player_id"])
        for r in roles
        if row.get(f"{r}_player_id") and row.get(f"{r}_team") in (None, team)
    ]


def _blocked(row: Row, p: Play) -> bool:
    """A kick blocked (at the posts, or a punt) by the man the record names, and nothing
    after it but the ball fallen on: no return (a tackle), touchdown or safety (later)."""
    at_posts = p.play_type in AT_POSTS
    blocked = (p.play_type == "punt" and row.get("punt_blocked")) or (
        at_posts and "blocked" in (p.field_goal_result, p.extra_point_result)
    )
    return bool(
        blocked
        and _ids(row, "blocked")
        and not _ids(row, *TACKLERS)
        and not p.touchdown
        and not row.get("safety")
        and not p.fumble
    )


def _skip(row: Row, p: Play) -> Skip | None:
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
    if at_posts and _kick(row, p) is None:
        return Skip(
            "blocked kick"
            if "blocked" in (p.field_goal_result, p.extra_point_result)
            else "aborted kick"
        )
    if p.fumble and _loose(row, p) is None and not _bobbled(row, p):
        return Skip("fumble lost" if row.get("fumble_lost") else "fumble")
    if any(row.get(k) for k in row if k.startswith("lateral_")) and not _fumbled_snap(row, p):
        return Skip("lateral")
    return None


def partial(row: Row, roster: Mapping[str, RosterEntry]) -> PartialCall | Skip | None:
    """The facts of one source row (cleaned, capture.py); `roster` by person id."""
    p = transform.play(row, 0)
    if p.play_type not in SNAP_TYPES and p.play_type not in KICKS:
        return None
    if p.play_type == "no_play" and not (p.penalty and p.play_type_nfl == "PENALTY"):
        return None  # a timeout or a comment
    if skip := _skip(row, p):
        return skip
    gained = float(p.yards_gained) if p.yards_gained is not None else None
    pass_lane, run_lane = _lane(p.pass_location), _lane(p.run_location)
    team = players(row, p, roster)
    kickoff = p.play_type == "kickoff"
    if kickoff:  # the record's offense receives: the kicking team is the call's
        flip: dict[Unit, Unit] = {"offense": "defense", "defense": "offense"}
        team = [x.model_copy(update={"unit": flip[x.unit]}) for x in team]
    pos = {pl.person: pl.pos for pl in team}
    beats: list[PartialBeat] = []
    picked: PartialBeat | None = None  # a muff picked up: the end of its return
    dropback: bool | None = None
    wiped = False
    rusher = _ids(row, "rusher")
    fouler = _ids(row, "penalty")
    foul = (p.penalty_type or "foul").lower()

    if p.play_type == "no_play":
        if p.penalty_type in PRE_SNAP:
            beats.append(PartialBeat(kind="foul", who=fouler, foul=foul, dead=True))
        else:
            wiped = True
            beats.append(PartialBeat(kind="foul", who=fouler, foul=foul, dead=False))
    elif _blocked(row, p):  # off the blocker's hands, and fallen on by the defense
        # A punt is kicked, then blocked; at the posts the block stands in for the attempt.
        if p.play_type == "punt":
            beats.append(PartialBeat(kind="punt", who=_ids(row, "punter")))
        beats.append(PartialBeat(kind="blocked", who=_ids(row, "blocked")))
        beats.append(PartialBeat(kind="fumble", how="lost"))
    elif p.play_type in AT_POSTS:
        result, side = _kick(row, p) or ("good", None)
        attempt = PartialBeat(
            kind="attempt", who=_ids(row, "kicker"), result=result, at=Spot(lane=side)
        )
        beats.append(attempt)
    elif p.play_type == "punt":
        how = _unreturned(row, p)
        out = float(p.kick_distance) if p.kick_distance is not None else None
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
            if p.touchdown and p.yardline_100 is not None:  # to the punting team's goal line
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
    elif _fumbled_snap(row, p) and not _bobbled(row, p):  # off the quarterback's hands
        dropback = False
        fumbler = _ids(row, "fumbled_1")
        if (
            not rusher
            or pos.get(rusher[0]) != "QB"
            or (fumbler != rusher and GROUPS.get(str(pos.get(fumbler[0]))) != "OL")
        ):  # a handoff or pitch gone wrong, or not a quarterback's snap: later
            return Skip("fumble lost" if row.get("fumble_lost") else "fumble")
        beats.append(PartialBeat(kind="muff", who=rusher))
    elif p.play_type == "run" and not p.qb_scramble:
        dropback = False
        if _bobbled(row, p):  # the snap off his hands first, gathered in again
            beats.append(PartialBeat(kind="bobble", who=_ids(row, "fumbled_1")))
        if rusher and pos.get(rusher[0]) != "QB":
            beats.append(PartialBeat(kind="handoff", who=rusher))
        beats.append(_end(row, p, gained, run_lane))
    elif p.sack:
        dropback = True
        sackers = _ids(row, "sack", "half_sack_1", "half_sack_2")
        beats.append(PartialBeat(kind="sack", who=sackers, at=Spot(x=gained)))
    elif p.qb_scramble:
        dropback = True
        beats += [PartialBeat(kind="scramble"), _end(row, p, gained, run_lane)]
    elif p.play_type == "pass":
        dropback = True
        air = float(p.air_yards) if p.air_yards is not None else None
        receiver = _ids(row, "receiver")
        throw_t = _num(row, "part_time_to_throw")
        if _bobbled(row, p):  # the snap off his hands first, gathered in again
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
    if p.fumble and not _bobbled(row, p):  # fallen on, or out (`_skip`): hit and down
        # where it came out, then loose
        # Out of bounds, he was driven out and it came loose going; else he went down.
        how = _loose(row, p)
        end = beats[-1]
        if how == "outOfBounds" and end.kind == "tackle":
            beats[-1] = end.model_copy(update={"kind": "outOfBounds", "who": []})
        elif how != "outOfBounds" and end.kind in ("outOfBounds", "touchdown"):
            # A touchdown here is the defense's, on the return: he went down where it came out.
            gained = float(row.get("yards_gained") or 0)
            at = (
                end.at
                if end.kind == "outOfBounds"
                else Spot(x=gained, lane=end.at.lane if end.at else None)
            )
            beats[-1] = end.model_copy(update={"kind": "tackle", "who": [], "at": at})
        # The hit's tacklers are the defense's (on a kick, the kicking team's); on a return,
        # the offense's stop the return.
        defense, offense = row.get("defteam"), row.get("posteam")
        if p.play_type == "punt":
            defense, offense = offense, defense
        if beats[-1].kind == "tackle":
            forced = _ids(row, "forced_fumble_player_1", "forced_fumble_player_2")
            hit = list(dict.fromkeys([*forced, *_ids_by(row, defense, *TACKLERS)]))
            beats[-1] = beats[-1].model_copy(update={"who": hit})
        beats.append(
            PartialBeat(kind="fumble", how="outOfBounds")
            if how == "outOfBounds"
            else PartialBeat(
                kind="fumble",
                who=_ids(row, "fumble_recovery_1"),
                how="lost" if how in ("lost", "returned") else None,
            )
        )
        if picked is not None:
            beats.append(picked)
        if how == "returned":  # back toward the offense's goal, from where it came out
            hit_x = beats[-2].at.x if beats[-2].at and beats[-2].at.x is not None else 0.0
            back = float(row.get("fumble_recovery_1_yards") or 0)
            if row.get("return_touchdown") and p.yardline_100 is not None:
                own_goal = -float(100 - p.yardline_100)
                beats.append(PartialBeat(kind="touchdown", at=Spot(x=own_goal)))
            else:
                beats.append(
                    PartialBeat(
                        kind="outOfBounds" if row.get("out_of_bounds") else "tackle",
                        who=[] if row.get("out_of_bounds") else _ids_by(row, offense, *TACKLERS),
                        at=Spot(x=hit_x - back),
                    )
                )
    if p.penalty and p.play_type != "no_play":
        beats.append(PartialBeat(kind="foul", who=fouler, foul=foul, dead=False))

    charted = any(k.startswith("ftn_") for k in row)
    hit = _ids(row, "qb_hit_1", "qb_hit_2")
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
    )
