"""Where eleven line up, from personnel and formation. Pure.

The server's counterpart of `web/src/plays/formations.ts`, but generative:
any personnel ('11', '4-2-5') and QB alignment, not a fixed list. Spots are
in the call's frame (call.py: yards from the ball, + downfield and to the
offense's right); `strong` (+1 or -1) is the side the tight end and the
flanker take, mirrored as a whole. Spacing follows formations.ts: linemen
1.55 yards apart just behind the ball, the neutral zone the ball's length,
wide receivers kept inside the sideline wherever the ball is.

Slots name a player's place in the call (LT, QB, RB, X, DE1, CB2, FS...);
`pos` is the drawing's vocabulary (the choreographer's speeds): T, G, C, TE,
QB, RB, FB, WR, DE, DT, NT, LB, CB, S.
"""

from dataclasses import dataclass

from fb.nfl.call import Point, QbLocation, Stance

HALF_WIDTH = 160 / 6  # yards from the middle of the field to a sideline
LINE_X = -0.8  # an offensive lineman's depth (the center's is -0.6)


@dataclass(frozen=True)
class Spot:
    """A place to line up, before anyone is put in it."""

    slot: str
    pos: str
    group: str  # QB, OL, TE, RB, WR, DL, LB, DB: who may fill it
    at: Point
    stance: Stance


def room(side: int, hash_: float) -> float:
    """Yards from the ball to the sideline on `side` (+1 right, -1 left)."""
    return HALF_WIDTH - side * hash_


def offense(
    backs: int,
    ends: int,
    receivers: int,
    linemen: int,
    alignment: QbLocation,
    offense_set: str | None,
    strong: int,
    hash_: float,
) -> list[Spot]:
    """Eleven spots: linemen, tight ends, the QB, backs and receivers."""
    s = strong
    out = [
        Spot(slot, pos, "OL", (-0.6 if slot == "C" else LINE_X, y), "stance3")
        for slot, pos, y in (
            ("LT", "T", -3.1), ("LG", "G", -1.55), ("C", "C", 0.0), ("RG", "G", 1.55),
            ("RT", "T", 3.1),
        )
    ]  # fmt: skip
    extra = [(s, "OT"), (-s, "OT2")][: max(0, linemen - 5)]
    out += [Spot(slot, "T", "OL", (-0.9, side * 4.65), "stance3") for side, slot in extra]
    outside = {side: 4.65 + 1.55 * sum(1 for e, _ in extra if e == side) for side in (1, -1)}
    end_spots = [(s, -0.9, "TE"), (-s, -0.9, "TE2"), (s, -1.6, "TE3"), (-s, -1.6, "TE4")]
    for i, (side, x, slot) in enumerate(end_spots[:ends]):
        y = side * (outside[side] + (1.3 if i >= 2 else 0))
        out.append(Spot(slot, "TE", "TE", (x, y), "stance3"))

    if alignment == "under center":
        out.append(Spot("QB", "QB", "QB", (-1.2, 0.0), "underCenter"))
    else:
        out.append(
            Spot("QB", "QB", "QB", (-4.0 if alignment == "pistol" else -5.0, 0.0), "shotgun")
        )

    empty = offense_set == "empty"
    if empty:
        receivers, backs = receivers + backs, 0
    back_spots: list[tuple[str, str, Point]]
    if alignment == "shotgun":
        back_spots = [("RB", "RB", (-5.0, s * 1.7)), ("RB2", "RB", (-5.0, -s * 1.7)),
                      ("FB", "FB", (-7.0, 0.0)), ("RB3", "RB", (-8.0, -s * 2.0))]  # fmt: skip
    elif alignment == "pistol":
        back_spots = [("RB", "RB", (-7.0, 0.0)), ("FB", "FB", (-4.5, s * 1.6)),
                      ("RB2", "RB", (-4.5, -s * 1.6)), ("RB3", "RB", (-8.0, -s * 2.0))]  # fmt: skip
    elif backs >= 2 and offense_set in (None, "i form"):
        back_spots = [("RB", "RB", (-6.8, 0.0)), ("FB", "FB", (-4.2, 0.0)),
                      ("RB2", "RB", (-4.2, -s * 1.5)), ("RB3", "RB", (-8.0, -s * 2.0))]  # fmt: skip
    else:
        back_spots = [("RB", "RB", (-6.5, 0.0)), ("FB", "FB", (-4.2, s * 1.4)),
                      ("RB2", "RB", (-4.2, -s * 1.4)), ("RB3", "RB", (-8.0, -s * 2.0))]  # fmt: skip
    out += [Spot(slot, pos, "RB", at, "stance2") for slot, pos, at in back_spots[:backs]]

    def wide(side: int, depth: float) -> float:
        return side * min(depth, room(side, hash_) - 6)

    # Split end weak, flanker strong, then slots inside them, weak side first.
    wr_spots = [
        ("X", (-0.9, wide(-s, 16))), ("Z", (-1.6, wide(s, 15))),
        ("SL", (-1.6, wide(-s, 9))), ("SL2", (-1.6, wide(s, 9))),
        ("SL3", (-1.6, wide(-s, 5.5))), ("SL4", (-1.6, wide(s, 5.5))),
    ]  # fmt: skip
    out += [Spot(slot, "WR", "WR", at, "stance2") for slot, at in wr_spots[:receivers]]
    return out


def victory() -> list[Spot]:
    """The kneel: everyone tight around the QB, a back deep (formations.ts `victory`)."""
    line = offense(0, 0, 0, 5, "under center", None, 1, 0.0)[:6]  # linemen and the QB
    return [
        *line,
        Spot("TE", "TE", "TE", (-0.9, 4.65), "stance3"),
        Spot("TE2", "TE", "TE", (-0.9, -4.65), "stance3"),
        Spot("UB1", "FB", "RB", (-2.6, -1.4), "stance2"),
        Spot("UB2", "RB", "RB", (-2.6, 1.4), "stance2"),
        Spot("RB", "RB", "RB", (-8.0, 0.0), "stance2"),
    ]


def wide_front(linemen: int) -> list[tuple[str, str, float]]:
    """Seven or more down linemen (a goal-line front): ends outside, tackles
    between, 2.4 yd apart."""
    ys = [round(2.4 * (i - (linemen - 1) / 2), 2) for i in range(linemen)]
    inside = [(f"DT{i + 1}", "DT", y) for i, y in enumerate(ys[1:-1])]
    return [("DE1", "DE", ys[0]), *inside, ("DE2", "DE", ys[-1])]


def defense(
    linemen: int, backers: int, dbs: int, against: list[Spot], strong: int,
    high: int = 2, corners: float = 6.0, deepest: float = 99.0,
) -> list[Spot]:  # fmt: skip
    """Eleven spots against the offense they see: corners over the widest
    receivers, `corners` yards off; nickel backs over the slots; the safeties
    as the coverage's shell shows (calls.py): `high` of them 10 yd or deeper,
    two apart, one in the middle, or none, the rest rolled down into the box. Nobody
    lines up deeper than `deepest`: by the goal line the end line is the back of the field."""
    s = strong
    fronts = {
        1: [("NT", "NT", 0.0)],
        2: [("DE1", "DE", -2.4), ("DE2", "DE", 2.4)],
        3: [("DE1", "DE", -3.6), ("NT", "NT", 0.0), ("DE2", "DE", 3.6)],
        4: [("DE1", "DE", -4.6), ("DT1", "DT", -1.2), ("DT2", "DT", 1.2), ("DE2", "DE", 4.6)],
        5: [("DE1", "DE", -5.4), ("DT1", "DT", -2.4), ("NT", "NT", 0.0), ("DT2", "DT", 2.4),
            ("DE2", "DE", 5.4)],
        6: [("DE1", "DE", -6.2), ("DT1", "DT", -3.6), ("DT3", "DT", -1.2), ("DT4", "DT", 1.2),
            ("DT2", "DT", 3.6), ("DE2", "DE", 6.2)],
        0: [],
    }  # fmt: skip
    front = fronts[linemen] if linemen in fronts else wide_front(linemen)
    out = [Spot(slot, pos, "DL", (0.9, y), "stance3") for slot, pos, y in front]
    lbs = {
        0: [], 1: [0.0], 2: [-2.4 * s, 2.2 * s], 3: [-3.5 * s, 0.0, 3.5 * s],
        4: [-5.5 * s, -2.0 * s, 2.0 * s, 5.5 * s],
    }  # fmt: skip
    lb_y = lbs.get(backers) or [round(-6.0 + 12.0 * i / (backers - 1), 2) for i in range(backers)]
    lb_names = {1: ["MLB"], 2: ["WLB", "MLB"], 3: ["WLB", "MLB", "SLB"]}.get(
        len(lb_y), [f"LB{i + 1}" for i in range(len(lb_y))]
    )
    out += [Spot(n, "LB", "LB", (4.5, y), "stance2") for n, y in zip(lb_names, lb_y, strict=True)]

    safeties = min(2, max(0, dbs - 2))
    n_corners = dbs - safeties
    wide = sorted(
        (a for a in against if a.group in ("WR", "TE", "RB") and abs(a.at[1]) > 5),
        key=lambda a: -abs(a.at[1]),
    )
    names = ["CB1", "CB2", "NB", "DB4", "DB5", "DB6", "DB7"]
    for i in range(n_corners):
        y = wide[i].at[1] if i < len(wide) else (-s if i % 2 == 0 else s) * (12.0 - i)
        depth = corners if i < 2 else 5.0
        out.append(Spot(names[i], "CB", "DB", (depth, y), "stance2"))
    # Deep: apart over the hashes (two high) or in the middle (one); down: in the box.
    far = min(15.0 if corners >= 10 else 13.0, deepest)  # prevent plays off
    fs: Point = (far, -s * 6.0) if high >= 2 else (far, 0.0) if high == 1 else (8.0, -s * 3.5)
    ss: Point = (min(far - 1.0, deepest), s * 6.5) if high >= 2 else (min(7.5, deepest), s * 4.5)
    if safeties == 2:
        out.append(Spot("FS", "S", "DB", fs, "idle"))
        out.append(Spot("SS", "S", "DB", ss, "idle"))
    elif safeties == 1:
        out.append(Spot("FS", "S", "DB", (far, 0.0) if high else (8.0, 0.0), "idle"))
    return out


KICK_SPOT = (-7.0, 0.0)  # where the holder puts the ball down: 7 yd behind it (formations.ts)
HOLD_AT = (KICK_SPOT[0] - 0.1, 0.73)  # the holder, beside it: the ball to his left


def field_goal() -> list[Spot]:
    """The kick: seven on the line, tight, a wing outside each end, the holder kneeling
    beside where the ball goes down, and the kicker back and to his left, a right-footed kicker's
    angle (formations.ts `fieldGoal`)."""
    line = [
        Spot(slot, pos, "OL", (-0.6 if slot == "C" else LINE_X, y), "stance3")
        for slot, pos, y in (
            ("LT", "T", -2.6), ("LG", "G", -1.3), ("C", "C", 0.0), ("RG", "G", 1.3),
            ("RT", "T", 2.6),
        )
    ]  # fmt: skip
    return [
        *line,
        Spot("TE", "TE", "TE", (-0.9, 3.9), "stance3"),
        Spot("TE2", "TE", "TE", (-0.9, -3.9), "stance3"),
        Spot("W", "TE", "TE", (-1.9, 5.0), "stance2"),
        Spot("W2", "TE", "TE", (-1.9, -5.0), "stance2"),
        Spot("H", "P", "H", HOLD_AT, "holdReady"),
        Spot("K", "K", "K", (KICK_SPOT[0] - 3.2, -1.3), "idle"),
    ]


def field_goal_block(deep: float) -> list[Spot]:
    """Against the kick: eight down in the gaps, a rusher off each edge, and a man back
    `deep` yards for a miss (formations.ts `fieldGoalBlock`)."""
    ys = (-4.55, -3.25, -1.95, -0.65, 0.65, 1.95, 3.25, 4.55)
    out = [
        Spot(f"DL{i + 1}", "DT" if abs(y) < 2 else "DE", "DL", (0.9, y), "stance3")
        for i, y in enumerate(ys)
    ]
    out += [
        Spot("EDGE", "LB", "LB", (1.2, -6.2), "stance2"),
        Spot("EDGE2", "LB", "LB", (1.2, 6.2), "stance2"),
        Spot("S", "S", "DB", (deep, 0.0), "idle"),
    ]
    return out


PUNT_SPOT = (-13.0, 0.0)  # where the punter's foot meets the ball (formations.ts)
PUNTER_AT = (-14.5, 0.0)  # where he takes the long snap
END_ROOM = 1.0  # how far inside an end line the deepest man lines up


def punt(hash_: float, yardline: int = 35) -> list[Spot]:
    """The spread punt: five on the line, a wing outside each tackle, the personal
    protector behind the center, a gunner wide on each side and the punter deep
    (formations.ts `punt`). Around the long snapper the line is linebackers: a punt unit
    has no other linemen (2023: linebackers, tight ends and backs, the gunners corners)."""
    line = [
        Spot(slot, pos, group, (-0.6 if slot == "C" else LINE_X, y), "stance3")
        for slot, pos, group, y in (
            ("LT", "LB", "LB", -3.0), ("LG", "LB", "LB", -1.5), ("C", "C", "OL", 0.0),
            ("RG", "LB", "LB", 1.5), ("RT", "LB", "LB", 3.0),
        )
    ]  # fmt: skip
    return [
        *line,
        Spot("W", "TE", "TE", (-1.5, 4.4), "stance2"),
        Spot("W2", "TE", "TE", (-1.5, -4.4), "stance2"),
        Spot("PP", "S", "DB", (-5.5, 0.6), "stance2"),
        Spot("G", "CB", "DB", (-0.9, gunner_y(1, hash_)), "stance2"),
        Spot("G2", "CB", "DB", (-0.9, gunner_y(-1, hash_)), "stance2"),
        Spot("P", "P", "P", (max(PUNTER_AT[0], END_ROOM / 2 - yardline - 10), 0.0), "shotgun"),
    ]


def gunner_y(side: int, hash_: float) -> float:
    """A gunner's place across: well wide, five yards inside the sideline at most."""
    return round(side * min(18.0, room(side, hash_) - 5.0), 2)


def punt_return(against: list[Spot], returner: Point) -> list[Spot]:
    """Against the punt: six on the line, two on each gunner (the vise) and the returner
    deep at `returner` (formations.ts `puntReturn`)."""
    out = [
        Spot(f"DL{i + 1}", "DE" if abs(y) > 4 else "DT", "DL", (0.9, y), "stance3")
        for i, y in enumerate((-5.0, -3.0, -1.0, 1.0, 3.0, 5.0))
    ]
    at = {sp.slot: sp.at for sp in against}
    for gunner, names in (("G", ("V1", "V2")), ("G2", ("V3", "V4"))):
        y = at[gunner][1]
        out += [
            Spot(n, "CB", "DB", (1.2, y + d), "stance2")
            for n, d in zip(names, (-1.0, 1.0), strict=True)
        ]
    return [*out, Spot("PR", "WR", "DB", returner, "idle")]


TEE = (0.0, 0.0)  # the ball on its tee, on the kicking team's line (formations.ts)
ONSIDE_MIDDLE = 15.0  # yards: the hands team's middle three, against an onside kick
ONSIDE_DEEP = 34.0  # ...and its returner (the up backs 14 yd in front of him)
KICKER_BACK = -6.0  # where the kicker starts his run up to it, before the snap


def kickoff(hash_: float) -> list[Spot]:
    """The kickoff: five a side along the line, a yard behind the ball, spread to the
    sidelines (outside, corners and safeties; inside, linebackers: 2023), and the kicker
    back for his run up (formations.ts `kickoff`)."""
    out = [Spot("K", "K", "K", (KICKER_BACK, 0.0), "idle")]
    for side, name in ((-1, "L"), (1, "R")):
        edge = room(side, hash_) - 2.0
        for i, (pos, group) in enumerate(
            (("LB", "LB"), ("LB", "LB"), ("S", "DB"), ("CB", "DB"), ("CB", "DB"))
        ):
            y = side * min(edge, 3.0 + i * (edge - 3.0) / 4)
            out.append(Spot(f"{name}{i + 1}", pos, group, (-1.0, round(y, 2)), "idle"))
    return out


def kickoff_return(hash_: float, returner: Point, middle: float = 24.0) -> list[Spot]:
    """Against the kickoff: five up front past the restraining line, three behind them at
    `middle`, two up backs in front of the returner, deep at `returner` (2023: tight ends,
    linebackers, backs and receivers). Against an onside kick, the hands team: all of them up
    (ONSIDE_MIDDLE, the returner at ONSIDE_DEEP) (formations.ts `kickoffReturn`)."""

    def across(y: float) -> float:
        """A place across the field (from the middle), from the ball."""
        lo, hi = -(room(-1, hash_) - 2.0), room(1, hash_) - 2.0
        return round(max(lo, min(hi, y - hash_)), 2)

    front = [("F1", "TE", "TE", -16.0), ("F2", "LB", "LB", -8.0), ("F3", "LB", "LB", 0.0),
             ("F4", "LB", "LB", 8.0), ("F5", "TE", "TE", 16.0)]  # fmt: skip
    middle_ = [("M1", "CB", "DB", -10.0), ("M2", "FB", "RB", 0.0), ("M3", "S", "DB", 10.0)]
    up = returner[0] - 14.0
    return [
        *(Spot(s, pos, g, (11.0, across(y)), "idle") for s, pos, g, y in front),
        *(Spot(s, pos, g, (middle, across(y)), "idle") for s, pos, g, y in middle_),
        Spot("U1", "RB", "RB", (up, round(returner[1] - 5.0, 2)), "idle"),
        Spot("U2", "WR", "WR", (up, round(returner[1] + 5.0, 2)), "idle"),
        Spot("KR", "WR", "WR", returner, "idle"),
    ]
