"""Completion: every gap filled, every fact kept, and a call the client can draw."""

import math
from typing import Any

import pytest

from fb.nfl import calls
from fb.nfl.call import (
    Attempt,
    BeatKind,
    Block,
    Blocked,
    Bobble,
    Burst,
    Dead,
    Evasion,
    FairCatch,
    Fielded,
    Foul,
    Fumble,
    Handoff,
    Interception,
    Juggle,
    Kickoff,
    Knockdown,
    Lane,
    Lateral,
    LeadBlock,
    Look,
    Man,
    Moment,
    Muff,
    OutOfBounds,
    PartialBeat,
    PartialCall,
    PartialPlayer,
    PlayCall,
    Pressure,
    Protect,
    Punt,
    QbLocation,
    Reach,
    Sack,
    Spot,
    Tackle,
    Throw,
    Touchdown,
    Zone,
    problems,
)
from fb.nfl.complete import (
    BEND,
    DRIVE_PACE,
    HASH,
    KICK_SCRAMBLE,
    POST,
    SHADE_MAX,
    SHADE_UNDER,
    SNAP_SCRAMBLE,
    SPEED,
    Completed,
    Styles,
    complete,
    length,
    nearest_on,
    pair_up,
    path_length,
    run_clock,
    shade,
    title,
    top_speed,
    weave,
)
from fb.nfl.formations import KICK_SPOT, PUNT_SPOT, TEE, defense, offense, room

OFFENSE = [("qb", "QB"), ("rb", "RB"), ("x", "WR"), ("z", "WR"), ("sl", "WR"), ("te", "TE"),
           ("lt", "T"), ("lg", "G"), ("c", "C"), ("rg", "G"), ("rt", "T")]  # fmt: skip
DEFENSE = [("de1", "DE"), ("dt1", "DT"), ("dt2", "DT"), ("de2", "DE"), ("wlb", "ILB"),
           ("mlb", "ILB"), ("cb1", "CB"), ("cb2", "CB"), ("nb", "CB"), ("fs", "FS"),
           ("ss", "SS")]  # fmt: skip
ALL_22 = [PartialPlayer(person=p, unit="offense", pos=pos) for p, pos in OFFENSE] + [
    PartialPlayer(person=p, unit="defense", pos=pos) for p, pos in DEFENSE
]


def partial(*beats: PartialBeat, **over: Any) -> PartialCall:
    base: dict[str, Any] = {"id": "101", "down": 2, "distance": 7, "yardline": 35, "hash": 0.0}
    return PartialCall(beats=list(beats), **(base | over))


def beat(kind: BeatKind, **over: Any) -> PartialBeat:
    return PartialBeat(kind=kind, **over)


def done(p: PartialCall, seed: str = "game:101", styles: Styles | None = None) -> PlayCall:
    out = complete(p, styles or Styles(), seed)
    assert problems(out.call) == [], problems(out.call)
    return out.call


def slot_of(p: PartialCall, person: str, seed: str = "game:101") -> str:
    people = complete(p, Styles(), seed).people
    return next(slot for slot, who in people.items() if who == person)


# A play of each kind ------------------------------------------------------------------

RUN = partial(
    beat("handoff", who=["rb"]),
    beat("tackle", who=["mlb"], at=Spot(x=6, lane="right")),
    players=ALL_22, dropback=False, gap="tackle", length=5.5,
)  # fmt: skip
PASS = partial(
    beat("throw", t=2.4, who=["z"], at=Spot(x=8, lane="left")),
    beat("catch", who=["z"]),
    beat("tackle", who=["cb1"], at=Spot(x=13, lane="left")),
    players=ALL_22, dropback=True,
)  # fmt: skip


def test_a_run_keeps_its_runner_spot_tackler_and_length() -> None:
    call = done(RUN)
    handoff = next(b for b in call.beats if isinstance(b, Handoff))
    tackle = next(b for b in call.beats if isinstance(b, Tackle))
    assert handoff.to == slot_of(RUN, "rb")
    assert tackle.at[0] == 6 and tackle.at[1] > 0  # right, as the record says
    assert tackle.by == [slot_of(RUN, "mlb")]
    # Time to spare: met, held up and driven, down, the pile till the record's whistle.
    assert tackle.contact is not None and tackle.whistle is not None
    assert 5.5 - BEND <= tackle.whistle <= 5.5  # its own length, bent to the record's
    # Met short of the spot, he drives the tackler on to it, no faster than a drive.
    after = tackle.after or 0.0
    assert tackle.contact < tackle.t <= tackle.contact + 1.0 + after / DRIVE_PACE
    assert after <= DRIVE_PACE * (tackle.t - tackle.contact) + 0.02
    assert tackle.whistle - tackle.t <= 1.5 + 12 / 60 + 1e-6
    assert length(call) == pytest.approx(tackle.whistle)
    assert {"beats.tackle.at.0", "beats.tackle.by", "beats.handoff.to",
            "offense.players", "situation.down"} <= set(call.facts)  # fmt: skip
    assert call.assignments[handoff.to].kind == "mesh"


def test_a_fumble_kept_comes_loose_on_the_hit_and_is_fallen_on_or_goes_out() -> None:
    def fumbled(end: BeatKind, loose: PartialBeat) -> PartialCall:
        hit = beat(end, who=["mlb"] if end == "tackle" else [], at=Spot(x=6, lane="right"))
        return partial(beat("handoff", who=["rb"]), hit, loose, players=ALL_22, dropback=False,
                       gap="tackle", length=7.0)  # fmt: skip

    mine = fumbled("tackle", beat("fumble", who=["rb"]))
    call = done(mine)
    tackle = next(b for b in call.beats if isinstance(b, Tackle))
    loose = next(b for b in call.beats if isinstance(b, Fumble))
    assert call.beats[-1] is loose and loose.by == slot_of(mine, "rb")
    assert 1.8 <= math.dist(loose.lands, tackle.at) <= 2.6  # off the pile
    assert loose.t - tackle.t == pytest.approx(1.0, abs=0.05)  # in the record's time
    assert abs(length(call) - 7.0) <= BEND
    assert "beats.fumble.by" in call.facts
    mate = done(fumbled("tackle", beat("fumble", who=["c"])))
    assert next(b for b in mate.beats if isinstance(b, Fumble)).by == "C"
    # Lost: the man the record names falls on it, else the first man on the carrier.
    theirs = done(fumbled("tackle", beat("fumble", who=["cb1"], how="lost")))
    assert next(b for b in theirs.beats if isinstance(b, Fumble)).by == "CB1"
    gone = fumbled("tackle", beat("fumble", who=["gone"], how="lost"))
    nobody = complete(gone, Styles(), "game:101")
    first = next(b for b in nobody.call.beats if isinstance(b, Tackle)).by[0]
    assert next(b for b in nobody.call.beats if isinstance(b, Fumble)).by == first
    assert "the tackler did" in nobody.notes[-1]
    out = done(fumbled("outOfBounds", beat("fumble", how="outOfBounds")))
    gone = next(b for b in out.beats if isinstance(b, Fumble))
    pushed = next(b for b in out.beats if isinstance(b, OutOfBounds))
    assert gone.by is None and abs(gone.lands[1]) > 160 / 6 and gone.lands[0] > pushed.at[0]
    assert "beats.fumble.how" in out.facts


def test_a_sacked_passer_whose_fumble_goes_out_was_flushed_toward_that_sideline() -> None:
    sacked = partial(beat("sack", who=["de2"], at=Spot(x=-8)), beat("fumble", how="outOfBounds"),
                     players=ALL_22, dropback=True, hash=3.1, length=6.3)  # fmt: skip
    call = done(sacked)
    sack = next(b for b in call.beats if isinstance(b, Sack))
    gone = next(b for b in call.beats if isinstance(b, Fumble))
    assert call.qb is not None and call.qb.out == sack.at  # he carries it out to the sack
    side = 1 if gone.lands[1] > 0 else -1
    assert sack.at[1] * side > 0 and abs(gone.lands[1] - sack.at[1]) < 8  # a short way out
    assert gone.t - sack.t < 2.0 and length(call) <= 6.3 + 0.5  # in the record's time


def test_a_fumble_run_back_is_scooped_up_off_the_hit_and_returned_to_the_record_end() -> None:
    def returned(end: PartialBeat) -> PartialCall:
        hit = beat("tackle", who=["mlb"], at=Spot(x=6, lane="right"))
        loose = beat("fumble", who=["cb1"], how="lost")
        return partial(beat("handoff", who=["rb"]), hit, loose, end, players=ALL_22,
                       dropback=False, gap="tackle", length=9.0)  # fmt: skip

    p = returned(beat("tackle", who=["c"], at=Spot(x=-6)))
    call = done(p)
    assert [b.kind for b in call.beats] == ["handoff", "tackle", "fumble", "tackle"]
    hit, back = [b for b in call.beats if isinstance(b, Tackle)]
    loose = next(b for b in call.beats if isinstance(b, Fumble))
    assert loose.by == slot_of(p, "cb1") and back.by == [slot_of(p, "c")]
    assert back.at[0] == -6 and hit.t < loose.t < back.t
    # The return, not the hit, takes the record's time (bent to within BEND).
    assert abs(length(call) - 9.0) <= BEND
    assert {"beats.fumble", "beats.tackle.at.0", "beats.tackle.by"} <= set(call.facts)
    scored = done(returned(beat("touchdown", at=Spot(x=-40))))
    assert [b.kind for b in scored.beats][-2:] == ["fumble", "touchdown"]
    td = next(b for b in scored.beats if isinstance(b, Touchdown))
    assert td.at[0] < -scored.situation.yardline  # in the offense's own end zone


def pancakes(call: PlayCall) -> list[str]:
    return [s for s, j in call.assignments.items() if isinstance(j, Block) and j.finish]


def test_a_long_run_had_one_block_won_at_the_hole_but_never_on_its_tackler() -> None:
    assert pancakes(done(RUN)) == []  # 6 yd: nothing to show for it
    for tackler in ("dt1", "dt2", "de1", "de2"):
        long = partial(
            beat("handoff", who=["rb"]),
            beat("tackle", who=[tackler], at=Spot(x=14, lane="right")),
            players=ALL_22, dropback=False, gap="guard", length=6.5,
        )  # fmt: skip
        call = done(long)
        [won] = pancakes(call)
        job = call.assignments[won]
        assert isinstance(job, Block)
        on = job.on
        assert on and on != slot_of(long, tackler)
        assert next(p for p in call.defense.players if p.slot == on).pos in ("DE", "DT", "NT")


def test_each_man_has_his_own_top_speed_always_the_same() -> None:
    assert top_speed("WR", 180, "a") > top_speed("WR", 220, "a")  # lighter is quicker
    assert top_speed("WR", 200, "a") == top_speed("WR", 200, "a")
    speeds = {top_speed("CB", None, f"man{i}") for i in range(50)}
    assert (
        len(speeds) > 20 and min(speeds) >= SPEED["CB"] * 0.95 and max(speeds) <= SPEED["CB"] * 1.05
    )
    assert top_speed("WR", 100, "a") <= SPEED["WR"] * 1.06 * 1.05  # never past the swings
    call = done(PASS)
    for a in [*call.offense.players, *call.defense.players]:
        assert a.speed and abs(a.speed / SPEED[a.pos] - 1) <= 0.12


def bursts(call: PlayCall) -> list[Burst]:
    return [f for f in call.feats if isinstance(f, Burst)]


def test_a_long_gain_has_a_burst_in_it_and_a_short_one_none() -> None:
    assert done(RUN).feats == []
    score = beat("touchdown", who=[], at=Spot(x=65, lane="left"))
    long = done(PASS.model_copy(update={"beats": [PASS.beats[0], PASS.beats[1], score]}))
    [burst] = bursts(long)
    throw = next(b for b in long.beats if isinstance(b, Throw))
    td = next(b for b in long.beats if isinstance(b, Touchdown))
    assert burst.by == throw.to and throw.t < burst.start < burst.end < td.t
    # With time to spare there is no other gear: he weaves at a runner's pace instead.
    spare = PASS.model_copy(update={"beats": [PASS.beats[0], PASS.beats[1], score], "length": 16.0})
    assert bursts(done(spare)) == []


def test_a_weave_is_as_long_as_asked_even_by_the_sideline() -> None:
    for start, end, want, lo, hi in [
        ((0.0, 0.0), (20.0, 0.0), 26.0, -20.0, 20.0),  # room to cut
        ((0.0, 0.0), (20.0, 0.0), 40.0, -20.0, 20.0),  # wider than WEAVE_WIDTH: more cuts
        ((0.0, 22.0), (20.0, 24.0), 26.0, -24.0, 24.5),  # along the sideline
    ]:
        via = weave(start, end, want, lo, hi)
        assert path_length([start, *via, end]) == pytest.approx(want, abs=0.1)
        assert all(lo <= y <= hi for _, y in via)


def test_a_tackler_the_runner_passed_runs_him_down_and_the_runner_never_bursts() -> None:
    ran = partial(
        beat("handoff", who=["rb"]), beat("tackle", who=["fs"], at=Spot(x=25, lane="right")),
        players=ALL_22, dropback=False, gap="tackle", length=6.5,
    )  # fmt: skip
    long = done(ran)
    tackle = next(b for b in long.beats if isinstance(b, Tackle))
    [burst] = bursts(long)
    assert burst.by == tackle.by[0] == slot_of(ran, "fs")
    met = tackle.contact if tackle.contact is not None else tackle.t
    assert burst.end == met and burst.start == pytest.approx(met - 1.0)
    # Some chase-downs end in a dive at his ankles: a fill.
    chase = partial(
        beat("handoff", who=["rb"]), beat("tackle", who=["fs"], at=Spot(x=25, lane="right")),
        players=ALL_22, dropback=False, gap="tackle", length=6.5,
    )  # fmt: skip
    dives = set()
    for n in range(20):
        call = done(chase, seed=f"game:{n}")
        by = next(b for b in call.beats if isinstance(b, Tackle)).by[0]
        dives |= {b.shoestring for b in bursts(call) if b.by == by}
    assert dives == {True, False}


def test_a_short_run_past_a_linebacker_is_run_down_but_not_one_a_safety_meets() -> None:
    def run_to(x: float, tackler: str) -> PlayCall:
        return done(partial(
            beat("handoff", who=["rb"]), beat("tackle", who=[tackler], at=Spot(x=x, lane="right")),
            players=ALL_22, dropback=False, gap="tackle", length=4.0,
        ))  # fmt: skip

    [burst] = bursts(run_to(9, "mlb"))
    assert burst.by == slot_of(RUN, "mlb")
    assert run_to(9, "fs").feats == []  # he waited downfield: he meets the runner
    assert run_to(4, "mlb").feats == []  # too short a run to be a chase


def test_a_pancake_on_a_long_run_a_sack_and_a_hit_that_spoils_the_throw_are_feats() -> None:
    def knocks(call: PlayCall) -> list[tuple[str, str]]:
        return [(f.kind, f.by) for f in call.feats if isinstance(f, Knockdown)]

    def run_to(x: float) -> PlayCall:
        return done(partial(
            beat("handoff", who=["rb"]), beat("tackle", who=["fs"], at=Spot(x=x, lane="right")),
            players=ALL_22, dropback=False, gap="guard", length=6.5,
        ))  # fmt: skip

    long = run_to(24)
    assert knocks(long) == [("pancake", pancakes(long)[0])]
    assert knocks(run_to(12)) == []  # a pancake, but it didn't make the play
    sacked = done(partial(beat("sack", who=["de2"], at=Spot(x=-8)), players=ALL_22, dropback=True))
    sack = next(b for b in sacked.beats if isinstance(b, Sack))
    assert knocks(sacked) == [("sack", sack.by)]
    assert knocks(done(PASS.model_copy(update={"qb_hit": ["mlb"]}))) == []  # caught anyway
    beats = [PASS.beats[0], beat("incomplete", who=[])]
    spoiled = done(PASS.model_copy(update={"qb_hit": ["mlb"], "beats": beats}))
    assert knocks(spoiled) == [("hit", slot_of(PASS, "mlb"))]


def test_a_point_on_a_path_nearest_another() -> None:
    pt, gone, off = nearest_on([(0.0, 0.0), (10.0, 0.0), (10.0, 10.0)], (12.0, 4.0))
    assert pt == (10.0, 4.0) and gone == 14.0 and off == 2.0


def test_a_long_run_gets_by_a_free_man_on_its_way_between_the_handoff_and_the_end() -> None:
    long = partial(
        beat("handoff", who=["rb"]), beat("tackle", who=["fs"], at=Spot(x=24, lane="right")),
        players=ALL_22, dropback=False, gap="guard", length=6.5,
    )  # fmt: skip
    calls = [done(long, seed=f"game:{i}") for i in range(30)]
    arms = [(c, f) for c in calls for f in c.feats if isinstance(f, Evasion)]
    assert 0 < len(arms) < len(calls)  # some runs, not all
    assert len({f.kind for _, f in arms}) > 1  # stiff arms, spins, jukes
    for c, f in arms:
        handoff = next(b for b in c.beats if isinstance(b, Handoff))
        tackle = next(b for b in c.beats if isinstance(b, Tackle))
        assert f.by == handoff.to and f.on not in tackle.by
        assert handoff.t < f.t < tackle.t
        assert not any(getattr(j, "on", None) == f.on for j in c.assignments.values())
    assert all(not isinstance(f, Evasion) for f in done(RUN).feats)  # 6 yd: too short


def test_a_long_run_may_have_a_lead_block_in_space_on_a_man_who_would_cut_it_off() -> None:
    long = partial(
        beat("handoff", who=["rb"]), beat("tackle", who=["fs"], at=Spot(x=30, lane="right")),
        players=ALL_22, dropback=False, gap="guard", length=7.0,
    )  # fmt: skip
    calls = [done(long, seed=f"game:{i}") for i in range(30)]
    leads = [(c, f) for c in calls for f in c.feats if isinstance(f, LeadBlock)]
    assert 0 < len(leads) < len(calls)
    for c, f in leads:
        handoff = next(b for b in c.beats if isinstance(b, Handoff))
        tackle = next(b for b in c.beats if isinstance(b, Tackle))
        assert f.by != handoff.to and f.on not in tackle.by
        assert f.by in {a.slot for a in c.offense.players}
        assert f.on in {a.slot for a in c.defense.players}
        assert handoff.t < f.t < tackle.t
        evaded = {e.on for e in c.feats if isinstance(e, Evasion)}
        assert f.on not in evaded
    assert all(not isinstance(f, LeadBlock) for f in done(RUN).feats)  # 6 yd: too short


def test_the_record_names_a_leaping_or_diving_catch_a_diving_breakup_and_a_pick() -> None:
    def moments(call: PlayCall) -> list[tuple[str, str]]:
        return [(f.kind, f.by) for f in call.feats if isinstance(f, Moment)]

    z = slot_of(PASS, "z")
    assert moments(done(PASS)) == []
    assert moments(done(PASS.model_copy(update={"contested": True}))) == [("leapingCatch", z)]
    ran_on = done(PASS.model_copy(update={"created": True}))  # ran on 5 yd after
    assert moments(ran_on) == [("oneHandedCatch", z)]
    down_there = PASS.model_copy(update={"created": True, "beats": [
        PASS.beats[0], PASS.beats[1], beat("tackle", who=["cb1"], at=Spot(x=9, lane="left")),
    ]})  # fmt: skip
    assert moments(done(down_there)) == [("divingCatch", z)]
    broken = [PASS.beats[0], beat("incomplete", who=["cb2"])]
    broke = PASS.model_copy(update={"beats": broken})
    assert moments(done(broke)) == []  # broken up, but not on a contested ball
    cb2 = slot_of(broke, "cb2")
    contested = broke.model_copy(update={"contested": True})
    [(kind, by)] = moments(done(contested))
    assert by == cb2 and kind in ("breakup", "divingBreakup")
    kinds = {moments(done(contested, f"game:{n}"))[0][0] for n in range(20)}
    assert kinds == {"breakup", "divingBreakup"}  # laid out for some: a fill
    picked = partial(
        beat("throw", who=["x"], at=Spot(x=20, lane="right")),
        beat("interception", who=["fs"]),
        beat("tackle", who=["lt"], at=Spot(x=10)),
        players=ALL_22, dropback=True,
    )  # fmt: skip
    assert moments(done(picked)) == [("pick", slot_of(picked, "fs"))]
    up = picked.model_copy(update={"contested": True})
    assert moments(done(up)) == [("leapingPick", slot_of(picked, "fs"))]


def test_a_catch_out_of_bounds_where_he_caught_it_is_a_toe_tap_at_the_sideline() -> None:
    def tapped(x: float) -> tuple[list[str], PlayCall]:
        out = beat("outOfBounds", at=Spot(x=x, lane="left"))
        call = done(PASS.model_copy(update={"beats": [PASS.beats[0], PASS.beats[1], out]}))
        return [f.by for f in call.feats if isinstance(f, Moment) and f.kind == "toeTap"], call

    by, call = tapped(8.5)
    assert by == [slot_of(PASS, "z")]
    throw = next(b for b in call.beats if isinstance(b, Throw))
    gone = next(b for b in call.beats if isinstance(b, OutOfBounds))
    assert abs(gone.at[1] - throw.at[1]) < 1.2  # caught at the line he goes out at
    assert tapped(13)[0] == []  # he ran on 5 yd first


def test_a_two_point_try_reads_good_or_no_good() -> None:
    score = [RUN.beats[0], beat("touchdown", who=[], at=Spot(x=2, lane="right"))]
    good = RUN.model_copy(update={"beats": score, "yardline": 98, "two_point": True})
    assert title(good, "inside zone") == "two-point try: good"
    stopped = good.model_copy(update={"beats": RUN.beats})
    assert title(stopped, "inside zone") == "two-point try: no good"


def test_a_touchdown_run_from_the_goal_line_is_punched_in_with_a_dive() -> None:
    def dives(call: PlayCall) -> list[str]:
        return [f.by for f in call.feats if isinstance(f, Moment) and f.kind == "dive"]

    score = [RUN.beats[0], beat("touchdown", who=[], at=Spot(x=2, lane="right"))]
    sneak = RUN.model_copy(update={"beats": score, "yardline": 98, "length": None})
    assert dives(done(sneak)) == [slot_of(sneak, "rb")]
    far = sneak.model_copy(update={"yardline": 95})
    assert dives(done(far)) == []  # from 5 yd he runs it in
    assert dives(done(RUN)) == []


def test_a_designed_qb_run_goes_from_where_he_takes_the_snap_and_a_sneak_straight_on() -> None:
    keep = partial(
        beat("tackle", who=["mlb"], at=Spot(x=2, lane="middle")),
        players=ALL_22, dropback=False, length=4.0, concept="sneak",
    )  # fmt: skip
    for i in range(10):
        call = done(keep, f"game:{i}")
        qb = next(a for a in call.offense.players if a.slot == "QB")
        assert call.qb is not None and call.qb.set == (qb.at[0], 0.0)  # no drop
        end = next(b for b in call.beats if isinstance(b, Tackle))
        assert all(abs(y) <= 1.0 for _, y in end.via or [])  # beside the center, no weave


def test_some_touchdowns_are_met_at_the_goal_line_and_stretched_over() -> None:
    score = [RUN.beats[0], beat("touchdown", who=[], at=Spot(x=8, lane="right"))]
    run_in = RUN.model_copy(update={"beats": score, "yardline": 92, "length": None})
    seen = 0
    for i in range(40):
        call = done(run_in, f"game:{i}")
        reach = [f for f in call.feats if isinstance(f, Reach)]
        if not reach:
            continue
        seen += 1
        td = next(b for b in call.beats if isinstance(b, Touchdown))
        defense = {a.slot for a in call.defense.players}
        assert reach[0].by == slot_of(run_in, "rb", f"game:{i}") and reach[0].on in defense
        assert reach[0].t == td.t
    assert 0 < seen < 40  # a fill, on some
    sneak = run_in.model_copy(update={"yardline": 98})
    for i in range(20):  # from the goal line he dives over the top instead
        assert not any(isinstance(f, Reach) for f in done(sneak, f"game:{i}").feats)


def test_out_of_the_pocket_he_rolls_out_toward_the_throw_and_escapes_pressure() -> None:
    inside = done(PASS).qb
    assert inside is not None and inside.out is None
    out = done(PASS.model_copy(update={"out_of_pocket": True}))
    assert out.qb is not None and out.qb.out is not None
    throw = next(b for b in out.beats if isinstance(b, Throw))
    wide = out.qb.out[1] - out.qb.set[1]
    assert 2.0 <= abs(wide) <= 5.5 and (wide > 0) == (throw.at[1] > 0)
    assert "qb.out" in out.facts
    assert not any(isinstance(f, Moment) for f in out.feats)  # out, but not pressed
    quick = done(PASS.model_copy(update={"out_of_pocket": True, "pressure": True}))
    assert not any(isinstance(f, Moment) for f in quick.feats)  # no time to escape anyone
    later = [PASS.beats[0].model_copy(update={"t": 3.8}), *PASS.beats[1:]]
    slow = PASS.model_copy(update={"out_of_pocket": True, "pressure": True, "beats": later})
    assert [(f.kind, f.by) for f in done(slow).feats if isinstance(f, Moment)] == [
        ("escape", slot_of(PASS, "qb"))
    ]


def test_a_bobbled_snap_is_gathered_in_before_he_drops_and_throws() -> None:
    bobbled = PASS.model_copy(update={"beats": [beat("bobble", who=["qb"]), *PASS.beats]})
    call = done(bobbled)
    assert not problems(call)
    bobble = next(b for b in call.beats if isinstance(b, Bobble))
    throw = next(b for b in call.beats if isinstance(b, Throw))
    qb = next(a for a in call.offense.players if a.slot == "QB")
    assert bobble.by == "QB" and bobble.t < bobble.gathered < throw.t
    assert 0.6 - 1e-6 <= math.dist(bobble.at, qb.at) <= 1.4 + 1e-6
    assert call.qb is not None and call.qb.t >= bobble.gathered + 0.3 - 0.01
    assert throw.t == 2.4 and "beats.throw.t" in call.facts  # time to set and throw
    assert call.title == "dropback: the snap bobbled, then tackled, +13"
    # The record's throw too soon for that: as soon as he can, and noted.
    quick = [beat("bobble", who=["qb"]), PASS.beats[0].model_copy(update={"t": 0.9}),
             *PASS.beats[1:]]  # fmt: skip
    out = complete(PASS.model_copy(update={"beats": quick}), Styles(), "game:101")
    late = next(b for b in out.call.beats if isinstance(b, Throw))
    assert late.t > 0.9 and "beats.throw.t" not in out.call.facts
    assert any("after the bobble" in n for n in out.notes)


def test_a_deep_ball_flies_as_fast_as_the_receiver_can_get_under_it() -> None:
    def pace(t: float, x: int = 40) -> tuple[str, float | None]:
        deep = [beat("throw", t=t, who=["z"], at=Spot(x=x, lane="left")), PASS.beats[1],
                beat("tackle", who=["cb1"], at=Spot(x=x + 4, lane="left"))]  # fmt: skip
        call = done(PASS.model_copy(update={"beats": deep, "route": "GO"}))
        assert not problems(call)
        throw = next(b for b in call.beats if isinstance(b, Throw))
        return throw.flight, throw.pace

    (lob, early), (_, late) = pace(1.6), pace(3.4)
    assert lob == "lob" and early is not None and late is not None
    assert 16.0 <= early < late == 21.0  # thrown early, it hangs for him; late, it is on a rope
    touch, quick = pace(2.6, 16)
    assert touch == "touch" and quick is not None and 19.0 <= quick <= 22.0
    assert pace(2.0, 6) == ("bullet", None)  # a bullet goes at its own speed


def test_a_bobbled_snap_is_gathered_in_before_he_hands_off() -> None:
    plain = next(b for b in done(RUN).beats if isinstance(b, Handoff))
    call = done(RUN.model_copy(update={"beats": [beat("bobble", who=["qb"]), *RUN.beats]}))
    bobble = next(b for b in call.beats if isinstance(b, Bobble))
    handoff = next(b for b in call.beats if isinstance(b, Handoff))
    assert bobble.t < bobble.gathered < handoff.t and handoff.t > plain.t
    assert call.title.startswith(f"{call.concept}: the snap bobbled, then tackled")


def test_a_lateral_is_pitched_back_and_across_where_the_catch_s_run_ends() -> None:
    pitched = PASS.model_copy(update={"beats": [
        *PASS.beats[:2], beat("lateral", who=["rb"], at=Spot(x=11)),
        beat("tackle", who=["cb1"], at=Spot(x=18, lane="left")),
    ]})  # fmt: skip
    call = done(pitched)
    lateral = next(b for b in call.beats if isinstance(b, Lateral))
    tackle = next(b for b in call.beats if isinstance(b, Tackle))
    assert (lateral.by, lateral.to) == (slot_of(pitched, "z"), slot_of(pitched, "rb"))
    assert lateral.at[0] == 11 and lateral.lands[0] < lateral.at[0]
    assert lateral.t < tackle.t and tackle.at[0] == 18
    assert "a lateral, then tackled" in call.title, call.title


def test_in_man_coverage_the_record_s_tackler_of_a_catch_was_on_the_target() -> None:
    covering = 0
    for catcher in ("x", "z", "sl", "te"):
        for who in ("cb1", "cb2", "nb", "mlb", "wlb"):
            p = PASS.model_copy(
                update={
                    "beats": [
                        beat("throw", t=2.4, who=[catcher], at=Spot(x=8, lane="left")),
                        beat("catch", who=[catcher]),
                        beat("tackle", who=[who], at=Spot(x=13, lane="left")),
                    ],
                    "look": Look(man=True),
                }
            )
            call = done(p)
            job = call.assignments[slot_of(p, who)]
            if isinstance(job, Man):
                covering += 1
                assert job.on == slot_of(p, catcher), (catcher, who)
    assert covering > 0


def test_a_run_s_tackler_being_blocked_beats_his_man_in_time_for_the_record() -> None:
    # Stopped at the line by a lineman his blocker had: he gets off it to make the tackle at
    # the record's time.
    for who, x in (("dt1", 1.0), ("de1", 0.0)):
        p = RUN.model_copy(
            update={
                "beats": [RUN.beats[0], beat("tackle", who=[who], at=Spot(x=x, lane="middle"))],
                "length": 2.8,
                "gap": "guard",
            }
        )
        out = complete(p, Styles(), "game:101")
        s = slot_of(p, who)
        assert any(isinstance(j, Block) and j.on == s for j in out.call.assignments.values())
        tackle = next(b for b in out.call.beats if isinstance(b, Tackle))
        assert tackle.contact is None or tackle.contact <= tackle.t
        assert abs(length(out.call) - 2.8) <= BEND and not out.notes


def test_a_completion_keeps_its_target_depth_time_and_side() -> None:
    call = done(PASS)
    throw = next(b for b in call.beats if isinstance(b, Throw))
    assert throw.to == slot_of(PASS, "z") and throw.t == 2.4 and throw.at[0] == 8
    assert throw.at[1] < 0  # left
    target = next(a for a in call.offense.players if a.slot == throw.to)
    assert target.at[1] < 0, "the target lines up on the side the ball goes"
    tackle = next(b for b in call.beats if isinstance(b, Tackle))
    assert tackle.at[0] == 13 and tackle.t > throw.t
    assert call.qb is not None and call.qb.t < throw.t


def test_the_record_s_hit_on_the_passer_lands_once_the_ball_is_gone() -> None:
    hit = done(PASS.model_copy(update={"qb_hit": ["mlb"]}))
    [press] = [b for b in hit.beats if isinstance(b, Pressure)]
    assert press.by == slot_of(PASS, "mlb") and press.hit and press.t == pytest.approx(2.65)
    assert hit.assignments[press.by].kind == "rush"  # a blitz
    assert {"beats.pressure.by", "beats.pressure.hit"} <= set(hit.facts)
    assert [b.kind for b in hit.beats] == ["throw", "pressure", "catch", "tackle"]


def test_pressure_without_a_name_comes_off_the_edge_and_never_on_a_quick_throw() -> None:
    pressed = done(PASS.model_copy(update={"pressure": True}))
    [press] = [b for b in pressed.beats if isinstance(b, Pressure)]
    assert not press.hit and press.t == 2.4 and press.by.startswith("DE")
    quick = PASS.model_copy(update={"pressure": True, "qb_hit": ["mlb"]})
    quick.beats[0] = quick.beats[0].model_copy(update={"t": 1.5})
    assert not any(isinstance(b, Pressure) for b in done(quick).beats)
    # The tackler can't also be at the passer.
    busy = done(PASS.model_copy(update={"qb_hit": ["cb1"]}))
    assert not any(isinstance(b, Pressure) for b in busy.beats)


def test_a_sack_an_interception_and_a_scramble() -> None:
    sack = done(partial(beat("sack", who=["de2"], at=Spot(x=-8)), players=ALL_22, dropback=True))
    s = next(b for b in sack.beats if isinstance(b, Sack))
    assert s.at[0] == -8 and s.by.startswith("DE")
    picked = partial(
        beat("throw", who=["x"], at=Spot(x=20, lane="right")),
        beat("interception", who=["fs"]),
        beat("tackle", who=["lt"], at=Spot(x=10)),
        players=ALL_22, dropback=True,
    )  # fmt: skip
    call = done(picked)
    by = next(b for b in call.beats if isinstance(b, Interception)).by
    tackle = next(b for b in call.beats if isinstance(b, Tackle))
    assert by == slot_of(picked, "fs") and tackle.by == [slot_of(picked, "lt")]
    assert tackle.at[0] == 10
    six = done(partial(
        beat("throw", who=["x"], at=Spot(x=20)), beat("interception", who=["fs"]),
        beat("touchdown", at=Spot(x=-35)), dropback=True,
    ))  # fmt: skip
    last = six.beats[-1]
    assert isinstance(last, Touchdown) and last.at[0] == -36
    run = done(partial(beat("scramble"), beat("outOfBounds", at=Spot(x=9, lane="left")),
                       dropback=True))  # fmt: skip
    assert [b.kind for b in run.beats] == ["scramble", "outOfBounds"]
    out = run.beats[-1]
    assert isinstance(out, OutOfBounds) and out.at[1] < -26


def test_nobody_named_chases_an_interception_but_the_intended_receiver_never_does() -> None:
    # The choreographer leaves the target where his route ended: he can't make the tackle.
    for seed in ("a", "b", "c", "d", "e"):
        picked = partial(
            beat("throw", who=["z"], at=Spot(x=7, lane="right")),
            beat("interception", who=["cb2"]),
            beat("tackle", at=Spot(x=-6, lane="right")),
            players=ALL_22, dropback=True,
        )  # fmt: skip
        call = done(picked, seed=seed)
        tackle = next(b for b in call.beats if isinstance(b, Tackle))
        assert tackle.by and slot_of(picked, "z", seed) not in tackle.by


def test_kneel_spike_and_fouls() -> None:
    kneel = done(partial(beat("kneel", at=Spot(x=-1)), concept="kneel"))
    assert kneel.offense.formation == "victory" and kneel.beats[0].kind == "kneel"
    assert {a.kind for a in kneel.assignments.values()} == {"stay", "qb"}
    spike = done(partial(beat("spike"), concept="spike"))
    assert spike.beats[0].kind == "spike"
    early = partial(beat("foul", who=["lt"], foul="false start", dead=True), players=ALL_22)
    call = done(early)
    flag = call.beats[0]
    assert len(call.beats) == 1 and isinstance(flag, Foul)
    assert flag.by == slot_of(early, "lt") and flag.t < 0
    wiped = done(partial(beat("foul", foul="offensive holding", dead=False), wiped=True))
    kinds = [b.kind for b in wiped.beats]
    assert "foul" in kinds and kinds[-1] != "foul", "the flag flies during the play"
    late = done(partial(*RUN.beats, beat("foul", foul="unnecessary roughness", dead=False),
                        players=ALL_22, dropback=False))  # fmt: skip
    flag, before = late.beats[-1], late.beats[-2]
    assert isinstance(flag, Foul) and isinstance(before, Tackle) and flag.t > before.t


def test_a_hold_by_a_blocker_on_a_free_man_happens_while_the_ball_is_live() -> None:
    plain = done(PASS)
    holder = next(
        who for who in ("lt", "lg", "c", "rg", "rt")
        if getattr(plain.assignments[slot_of(PASS, who)], "on", None)
    )  # fmt: skip
    hold = beat("foul", who=[holder], foul="offensive holding", dead=False)
    held = done(PASS.model_copy(update={"beats": [*PASS.beats, hold]}))
    flag = next(b for b in held.beats if isinstance(b, Foul))
    throw = next(b for b in held.beats if isinstance(b, Throw))
    job = held.assignments[flag.by]
    assert isinstance(job, Protect) and job.on
    assert 0.9 <= flag.t <= throw.t - 0.3 and held.beats.index(flag) < held.beats.index(throw)
    # A holder whose man makes the tackle: no grab, so the flag waits for the end, as before.
    tackler = done(partial(*RUN.beats, beat("foul", who=["rg"], foul="offensive holding",
                   dead=False), players=ALL_22, dropback=False))  # fmt: skip
    rg = tackler.assignments[slot_of(RUN, "rg")]
    tackle = next(b for b in tackler.beats if isinstance(b, Tackle))
    if isinstance(rg, Block) and rg.on in tackle.by:
        assert isinstance(tackler.beats[-1], Foul)


def test_the_same_seed_gives_the_same_call_and_another_seed_another() -> None:
    bare = partial(beat("tackle", at=Spot(x=4)), dropback=False)
    assert done(bare, "a") == done(bare, "a")
    assert len({done(bare, str(i)).model_dump_json() for i in range(6)}) > 1


def test_the_teams_season_decides_what_the_record_leaves_open() -> None:
    heavy = Styles(offense={"off.personnel|early|run": {"12": 500}})
    calls = [done(partial(beat("tackle", at=Spot(x=3)), dropback=False), str(i), heavy)
             for i in range(10)]  # fmt: skip
    assert sum(c.offense.personnel == "12" for c in calls) >= 8  # the league pulls a little
    look = partial(beat("tackle", at=Spot(x=3)), dropback=False,
                   look=Look(offense_personnel="21", defense_personnel="3-4-4",
                             formation="under center"))  # fmt: skip
    call = done(look, styles=heavy)
    assert (call.offense.personnel, call.defense.front, call.offense.formation) == (
        "21",
        "3-4",
        "under center",
    )
    assert {"offense.personnel", "defense.personnel", "offense.formation"} <= set(call.facts)


def test_a_second_quarterback_the_ball_goes_to_is_not_the_passer() -> None:
    two = [x if x.person != "x" else x.model_copy(update={"pos": "QB"}) for x in ALL_22]
    p = partial(beat("throw", t=2.0, who=["x"], at=Spot(x=5, lane="right")),
                beat("catch", who=["x"]), beat("tackle", at=Spot(x=7)),
                players=two, dropback=True)  # fmt: skip
    call = done(p)
    assert next(b for b in call.beats if isinstance(b, Throw)).to != "QB"
    assert slot_of(p, "qb") == "QB"


# Formations and blocking ---------------------------------------------------------------


@pytest.mark.parametrize("hash_", [-3.1, 0.0, 3.1])
@pytest.mark.parametrize("personnel", ["00", "01", "10", "11", "12", "13", "14", "21", "22", "31"])
@pytest.mark.parametrize("alignment", ["shotgun", "under center", "pistol"])
def test_every_formation_has_eleven_onside_and_in_bounds(
    personnel: str, alignment: QbLocation, hash_: float
) -> None:
    backs, ends = int(personnel[0]), int(personnel[1])
    spots = offense(backs, ends, 10 - 5 - backs - ends, 5, alignment, None, 1, hash_)
    assert len(spots) == 11 and len({s.slot for s in spots}) == 11
    assert all(s.at[0] < 0 for s in spots)
    assert all(-room(-1, hash_) < s.at[1] < room(1, hash_) for s in spots)
    fronts = (
        "4-2-5",
        "3-4-4",
        "4-3-4",
        "2-4-5",
        "3-2-6",
        "4-1-6",
        "5-2-4",
        "7-3-1",
        "4-6-1",
        "0-6-5",
        "6-4-1",
        "8-2-1",
    )  # goal line, or all charted LB
    for front in fronts:
        dl, lb, db = (int(n) for n in front.split("-"))
        d = defense(dl, lb, db, spots, 1, high=2)
        assert len(d) == 11 and len({s.slot for s in d}) == 11 and all(s.at[0] > 0 for s in d)


def test_blocks_pair_one_to_one_and_never_cross() -> None:
    at = {"LT": (-0.8, -3.1), "LG": (-0.8, -1.55), "C": (-0.6, 0.0), "RG": (-0.8, 1.55),
          "RT": (-0.8, 3.1), "DE1": (0.9, -4.6), "NT": (0.9, 0.0), "DE2": (0.9, 4.6),
          "MLB": (4.5, 0.0)}  # fmt: skip
    pairs = pair_up(["LT", "LG", "C", "RG", "RT"], ["DE1", "NT", "DE2", "MLB"], at)
    assert len(set(pairs.values())) == len(pairs)
    ordered = sorted(pairs.items(), key=lambda kv: at[kv[0]][1])
    ys = [at[d][1] for _, d in ordered]
    assert ys == sorted(ys), "a crossed pair"
    assert pairs["LT"] == "DE1" and pairs["RT"] == "DE2"


def test_a_man_held_up_may_be_driven_back_the_ball_spotted_at_his_furthest_point() -> None:
    catch = partial(
        beat("throw", t=1.2, who=["z"], at=Spot(x=6, lane="left")),
        beat("catch", who=["z"]),
        beat("tackle", who=["cb1"], at=Spot(x=6, lane="left")),
        players=ALL_22, dropback=True, length=4.0,
    )  # fmt: skip
    driven = 0
    for n in range(12):
        call = done(catch, seed=f"game:{n}")
        tackle = next(b for b in call.beats if isinstance(b, Tackle))
        assert tackle.at[0] == 6  # the record's spot, whatever happens to him
        if tackle.down is not None:
            assert tackle.contact is not None and tackle.t - tackle.contact >= 0.4
            assert 0 < tackle.at[0] - tackle.down[0] <= 2.0 + 1e-6  # back toward his own goal
            driven += 1
    assert 0 < driven < 12


def test_a_run_clock_keeps_an_even_pace_but_for_its_stops() -> None:
    path = [(0.0, 0.0), (10.0, 0.0), (20.0, 0.0)]
    even = run_clock(path, 1.0, 5.0, [])
    assert even(10.0) == pytest.approx(3.0) and even(20.0) == pytest.approx(5.0)
    # A second's wait at 4 yd, and a second dragging a man 1.5 yd from 12 yd: the rest of
    # the run, 18.5 yd, takes the other two seconds.
    stopped = run_clock(path, 1.0, 5.0, [(4.0, 1.0, 0.0), (12.0, 1.0, 1.5)])
    pace = 18.5 / 2.0
    assert stopped(4.0) == pytest.approx(1.0 + 4.0 / pace)
    assert stopped(5.0) == pytest.approx(2.0 + 5.0 / pace)
    assert stopped(12.0) == pytest.approx(2.0 + 12.0 / pace)
    assert stopped(13.5) == pytest.approx(3.0 + 12.0 / pace)
    assert stopped(20.0) == pytest.approx(5.0)


def test_a_run_out_of_bounds_with_time_to_spare_fakes_out_then_waits_for_its_hole() -> None:
    def out_of_bounds(length: float) -> PlayCall:
        return done(partial(
            beat("handoff", who=["rb"]), beat("outOfBounds", at=Spot(x=4, lane="right")),
            players=ALL_22, dropback=False, gap="end", length=length,
        ))  # fmt: skip

    quick, slow = out_of_bounds(2.9), out_of_bounds(6.5)
    h0 = next(b for b in quick.beats if isinstance(b, Handoff))
    h1 = next(b for b in slow.beats if isinstance(b, Handoff))
    assert h0.out is None  # a second or less to spare: he only waits for his hole
    assert h1.out is not None and h1.t > h0.t + 0.5  # more: he fakes out first, then takes it
    rb = next(a for a in slow.offense.players if a.slot == h1.to)
    assert h1.out[1] * h1.at[1] <= 0 or abs(h1.out[1] - rb.at[1]) >= 2.9  # out to the side
    for h in (h0, h1):
        assert h.wait is None or 0.15 <= h.wait <= 1.0


def test_a_carrier_with_time_to_spare_weaves_and_never_crawls() -> None:
    # Six yards in a record of nine seconds: he cuts back and forth, at a runner's pace.
    slow = partial(
        beat("handoff", who=["rb"]),
        beat("tackle", who=["mlb"], at=Spot(x=6, lane="middle")),
        players=ALL_22, dropback=False, length=9.0,
    )  # fmt: skip
    call = done(slow)
    handoff = next(b for b in call.beats if isinstance(b, Handoff))
    tackle = next(b for b in call.beats if isinstance(b, Tackle))
    assert tackle.via and tackle.at[0] == 6
    run = path_length([handoff.at, *tackle.via, tackle.at])
    met = tackle.contact if tackle.contact is not None else tackle.t
    # Moving, that is: the time to spare first goes into a wait at the hole and a man dragged.
    drag = sum(f.drag or 0.0 for f in call.feats if isinstance(f, Evasion))
    assert run / (met - handoff.t - (handoff.wait or 0.0) - drag) > 4.0  # yards a second
    assert all(abs(y + call.situation.hash) < 26.7 for _, y in tackle.via)


def test_a_carrier_in_the_open_with_time_to_spare_stumbles_or_juggles_before_he_weaves() -> None:
    # A long catch, tackled ten yards on in a slow record by a linebacker, far off even cast
    # on the throw: he stumbles (a failure, keeping his feet) in the middle of his run, or
    # juggles the catch as he makes it.
    deep = partial(
        beat("throw", t=2.0, who=["z"], at=Spot(x=30, lane="left")),
        beat("catch", who=["z"]),
        beat("tackle", who=["mlb"], at=Spot(x=40, lane="left")),
        players=ALL_22, dropback=True, length=12.0,
    )  # fmt: skip
    kinds = set()
    for seed in "abcdefgh":
        call = done(deep, seed)
        tackle = next(b for b in call.beats if isinstance(b, Tackle))
        met = tackle.contact if tackle.contact is not None else tackle.t
        for f in call.failures:
            kinds.add(f.kind)
            assert f.by == tackle_carrier(call) and f.end is not None and f.end < met
            if isinstance(f, Juggle):
                assert 0.4 <= f.end - f.t <= 0.8 + 1e-6
                assert f.t < next(b for b in call.beats if isinstance(b, Throw)).t + 3.0
            else:
                assert 0.5 <= f.end - f.t <= 1.0 + 1e-6
    assert kinds == {"stumble", "juggle"}
    # In traffic (a run tackled six yards on by a linebacker) the time is a weave, not a fall.
    slow = partial(
        beat("handoff", who=["rb"]),
        beat("tackle", who=["mlb"], at=Spot(x=6, lane="middle")),
        players=ALL_22, dropback=False, length=9.0,
    )  # fmt: skip
    assert done(slow).failures == []


def tackle_carrier(call: PlayCall) -> str:
    """Who has it when the down's tackle comes: the catch's target, else the handoff's."""
    throw = next((b for b in call.beats if isinstance(b, Throw)), None)
    hand = next((b for b in call.beats if isinstance(b, Handoff)), None)
    return throw.to if throw else hand.to if hand else ""


# Meeting the record's time ---------------------------------------------------------------


def quick_catch(tackler: str, length: float, lane: Lane = "left", **look: Any) -> PartialCall:
    """A short completion over in `length` s, tackled by `tackler` two yards on."""
    return partial(
        beat("throw", t=2.0, who=["z"], at=Spot(x=6, lane=lane)),
        beat("catch", who=["z"]),
        beat("tackle", who=[tackler], at=Spot(x=8, lane=lane)),
        players=ALL_22, dropback=True, length=length, look=Look(**look),
    )  # fmt: skip


@pytest.mark.parametrize("seed", ["a", "b", "c", "d"])
def test_a_named_tackler_is_brought_near_enough_to_make_the_records_time(seed: str) -> None:
    out = complete(quick_catch("fs", 3.4, coverage="cover 3", man=False), Styles(), seed)
    assert out.notes == []
    # The play's own length, bent to within BEND of the record's.
    assert abs(length(out.call) - 3.4) <= BEND + 0.02
    slot = next(b for b in out.call.beats if isinstance(b, Tackle)).by[0]
    job = out.call.assignments[slot]
    assert job.kind == "zone" and job.at[0] < 16  # rolled down from the deep third


@pytest.mark.parametrize("seed", ["a", "b", "c", "d"])
def test_a_rusher_who_tackles_after_a_catch_drops_and_another_rushes_for_him(seed: str) -> None:
    p = quick_catch("de1", 3.4, "middle", rushers=4, coverage="cover 3", man=False)
    out = complete(p, Styles(), seed)
    assert problems(out.call) == [] and out.notes == []
    slot = next(b for b in out.call.beats if isinstance(b, Tackle)).by[0]
    jobs = out.call.assignments
    assert jobs[slot].kind == "zone"
    assert sum(j.kind == "rush" for j in jobs.values()) == 4  # the record's count
    assert not any(getattr(j, "on", None) == slot for j in jobs.values())  # unblocked


def test_a_tackler_too_far_to_make_it_is_left_and_noted() -> None:
    # The far end, across the field from a catch at the sideline: no drop gets him there.
    out = complete(quick_catch("de1", 2.9, rushers=4), Styles(), "a")
    assert any("the record has it over" in n for n in out.notes)


def kick(result: str | None, lane: Lane | None = None, **over: Any) -> PartialCall:
    at = Spot(lane=lane)
    attempt = beat("attempt", who=["k"], result=result, at=at)
    base: dict[str, Any] = {"concept": "field goal", "down": 4, "yardline": 73, "hash": -HASH}
    kicker = [PartialPlayer(person="k", unit="offense", pos="K")]
    return partial(attempt, players=kicker, **(base | over))


def test_a_kick_goes_to_the_posts_as_the_record_says() -> None:
    def ends(p: PartialCall) -> Attempt:
        call = done(p)
        assert call.offense.formation == "field goal" and call.concept == p.concept
        return next(b for b in call.beats if isinstance(b, Attempt))

    good = ends(kick("good"))
    end_line, middle = 100 - 73 + 10, HASH  # the posts, seen from a ball on the left hash
    assert good.by == "K" and good.result == "good" and good.at[0] == end_line
    assert abs(good.at[1] - middle) < POST
    wide = ends(kick("wide", "left"))
    assert wide.at[1] < middle - POST  # the kicker's left: the offense's
    assert ends(kick("wide", "right")).at[1] > middle + POST
    assert ends(kick("upright", "right")).at[1] == pytest.approx(middle + POST)
    assert ends(kick("short")).at[0] < end_line
    assert ends(kick("crossbar")).result == "crossbar"
    call = done(kick("good"))
    assert {a.slot: a for a in call.offense.players}["K"].pos == "K"
    attempt = next(b for b in call.beats if isinstance(b, Attempt))
    flight = math.hypot(attempt.at[0] - KICK_SPOT[0], attempt.at[1] - KICK_SPOT[1]) / 19 * 60
    assert length(call) == pytest.approx((round(attempt.t * 60) + round(flight) + 40) / 60)


def test_a_kick_has_its_unit_against_the_block_and_reads_how_it_went() -> None:
    call = done(kick("good"))
    jobs = call.assignments
    assert jobs["H"].kind == "hold" and jobs["K"].kind == "kick"
    blocked = {j.on for j in jobs.values() if isinstance(j, Protect) and j.on}
    rushers = [s for s, j in jobs.items() if j.kind == "rush"]
    assert len(blocked) == 9 and len(rushers) == 10  # one comes free off an edge
    assert title(kick("good"), "field goal") == "field goal: good, 44 yd"
    assert title(kick("wide", "left"), "field goal") == "field goal: no good, wide left, 44 yd"
    xp = kick("upright", concept="extra point", yardline=85, down=None, distance=None)
    assert title(xp, "extra point") == "extra point: no good, off the upright"
    assert done(xp).situation.yardline == 85


def test_a_blocked_kick_comes_off_a_free_edge_s_hands_and_drops_behind_the_line() -> None:
    people = [PartialPlayer(person="k", unit="offense", pos="K"),
              PartialPlayer(person="de", unit="defense", pos="DE")]  # fmt: skip
    lost = beat("fumble", how="lost")
    fg = partial(beat("blocked", who=["de"]), lost, players=people, concept="field goal",
                 down=4, yardline=73, hash=-HASH)  # fmt: skip
    punt = partial(beat("punt", who=["pt"]), beat("blocked", who=["de"]), lost,
                   players=[*people, PartialPlayer(person="pt", unit="offense", pos="P")],
                   concept="punt", down=4, yardline=30, hash=0.0)  # fmt: skip
    for p, spot, edges in ((fg, KICK_SPOT, ("EDGE", "EDGE2")), (punt, PUNT_SPOT, ("DL1", "DL6"))):
        call = done(p)
        assert not problems(call)
        block = next(b for b in call.beats if isinstance(b, Blocked))
        loose = next(b for b in call.beats if isinstance(b, Fumble))
        assert block.by in edges and slot_of(p, "de") == block.by
        assert call.assignments[block.by].kind == "rush"
        assert not any(
            isinstance(j, Protect) and j.on == block.by for j in call.assignments.values()
        )
        assert math.dist(block.at, spot) < 4  # just off the foot
        assert block.at[0] - loose.lands[0] >= 2.0 - 0.01  # it drops back, behind the line
        assert loose.by == block.by and loose.t > block.t
        assert length(call) == pytest.approx(loose.t + 0.2, abs=0.02)
    assert [b.kind for b in done(punt).beats] == ["punt", "blocked", "fumble"]
    assert done(fg).title == "field goal: blocked" and done(punt).title == "punt: blocked"


def test_a_blocked_kick_is_run_back_to_the_next_down_kept_or_rolls_out_for_a_safety() -> None:
    people = [PartialPlayer(person="k", unit="offense", pos="K"),
              PartialPlayer(person="de", unit="defense", pos="DE")]  # fmt: skip
    kick = {"players": people, "concept": "field goal", "down": 4, "yardline": 70, "hash": 0.0}
    back = partial(beat("blocked", who=["de"]), beat("fumble", how="lost"),
                   beat("tackle", at=Spot(x=-20)), **kick)  # fmt: skip
    call = done(back)
    block, loose, end = call.beats
    assert isinstance(block, Blocked) and isinstance(loose, Fumble) and isinstance(end, Tackle)
    assert any(a.slot == loose.by for a in call.defense.players)  # the blocking side has it
    assert end.at[0] == pytest.approx(-20) and end.t > loose.t > block.t
    assert "beats.tackle.at.0" in call.facts
    # The next down ahead of the line: off the block it went on, and is run back from there.
    on = done(back.model_copy(update={"beats": [*back.beats[:2], beat("tackle", at=Spot(x=6))]}))
    assert next(b for b in on.beats if isinstance(b, Fumble)).lands[0] > 6
    kept = partial(beat("blocked", who=["de"]), beat("fumble"),
                   beat("tackle", at=Spot(x=4)), **kick)  # fmt: skip
    mine = next(b for b in done(kept).beats if isinstance(b, Fumble))
    assert any(a.slot == mine.by for a in done(kept).offense.players)
    safety = partial(beat("punt", who=["k"]), beat("blocked", who=["de"]),
                     beat("fumble", how="outOfBounds", at=Spot(x=-8)), players=people,
                     concept="punt", down=4, yardline=8, hash=0.0)  # fmt: skip
    out = next(b for b in done(safety).beats if isinstance(b, Fumble))
    assert out.by is None and out.lands[0] < -8 - 10  # out the back of the end zone


def test_a_direct_snap_is_a_wildcat_and_a_wild_snap_skitters_out_over_the_near_sideline() -> None:
    snap = [beat("muff", who=["rb"]), beat("fumble", how="lost")]
    call = done(partial(*snap, players=ALL_22, dropback=False, snapped="rb", hash=HASH))
    at = {a.slot: a for a in call.offense.players}
    people = complete(partial(*snap, players=ALL_22, dropback=False, snapped="rb"), Styles(),
                      "game:101").people  # fmt: skip
    assert people["QB"] == "rb" and at["QB"].pos == "RB"  # he stands where the QB would
    assert any(people[a.slot] == "qb" and a.pos == "QB" for a in call.offense.players)
    wild = done(partial(beat("muff", who=["qb"]), beat("fumble", how="outOfBounds", at=Spot(x=-3)),
                        players=ALL_22, dropback=False, hash=HASH))  # fmt: skip
    loose = next(b for b in wild.beats if isinstance(b, Fumble))
    assert loose.by is None and loose.lands[0] == -3
    assert loose.lands[1] < -(room(-1, HASH))  # over the nearer sideline


def punted(end: PartialBeat, x: float | None = 44.0, **over: Any) -> PartialCall:
    kick_ = beat("punt", who=["pt"], at=Spot(x=x))
    base: dict[str, Any] = {"concept": "punt", "down": 4, "yardline": 30, "hash": 0.0}
    people = [PartialPlayer(person="pt", unit="offense", pos="P"),
              PartialPlayer(person="pr", unit="defense", pos="WR")]  # fmt: skip
    return partial(kick_, end, players=people, **(base | over))


def test_a_punt_nobody_returns_ends_where_the_record_says() -> None:
    fair = done(punted(beat("fairCatch", who=["pr"])))
    kicked = next(b for b in fair.beats if isinstance(b, Punt))
    assert fair.offense.formation == "punt" and kicked.by == "P" and kicked.at[0] == 44
    assert any(isinstance(b, FairCatch) and b.by == "PR" for b in fair.beats)
    assert slot_of(punted(beat("fairCatch", who=["pr"])), "pr") == "PR"
    flight = math.dist(PUNT_SPOT, kicked.at) / 13 * 60
    assert length(fair) == pytest.approx((round(kicked.t * 60) + round(flight) + 12) / 60)
    for how in ("downed", "outOfBounds", "touchback"):
        call = done(punted(beat("dead", how=how)))
        kicked = next(b for b in call.beats if isinstance(b, Punt))
        dead = next(b for b in call.beats if isinstance(b, Dead))
        assert dead.how == how and dead.t > kicked.t
        assert length(call) == pytest.approx((round(dead.t * 60) + 10) / 60)
        if how == "downed":
            assert dead.at[0] == 44 and dead.by in ("G", "G2") and kicked.at[0] < 44
        if how == "outOfBounds":  # past a sideline
            assert abs(dead.at[1]) > 160 / 6
        if how == "touchback":
            assert dead.at[0] > 70  # in the end zone, from the 30
    jobs = fair.assignments
    assert jobs["G"].kind == "cover" and jobs["PR"].kind == "return"
    assert {j.on for j in jobs.values() if isinstance(j, Man)} == {"G", "G2"}


def test_a_punt_reads_how_it_ended() -> None:
    assert title(punted(beat("fairCatch")), "punt") == "punt: fair catch, 44 yd"
    assert title(punted(beat("dead", how="touchback"), x=None), "punt") == "punt: touchback"


def returned(end: PartialBeat, x: float = 44.0, **over: Any) -> PartialCall:
    kick_ = beat("punt", who=["pt"], at=Spot(x=x))
    base: dict[str, Any] = {"concept": "punt", "down": 4, "yardline": 30, "hash": 0.0}
    people = [PartialPlayer(person="pt", unit="offense", pos="P"),
              PartialPlayer(person="cv", unit="offense", pos="LB"),
              PartialPlayer(person="pr", unit="defense", pos="WR")]  # fmt: skip
    fielded = beat("fielded", who=["pr"])
    return partial(kick_, fielded, end, players=people, **(base | over))


def test_a_punt_return_runs_back_the_record_s_yards_to_its_end() -> None:
    p = returned(beat("tackle", who=["cv"], at=Spot(x=36.0)))
    call = done(p)
    kicked = next(b for b in call.beats if isinstance(b, Punt))
    tackle = next(b for b in call.beats if isinstance(b, Tackle))
    assert any(isinstance(b, Fielded) and b.by == "PR" for b in call.beats)
    assert kicked.at[0] == 44 and tackle.at[0] == 36
    assert tackle.by == [slot_of(p, "cv")]
    catch_t = (round(kicked.t * 60) + round(math.dist(PUNT_SPOT, kicked.at) / 13 * 60)) / 60
    assert tackle.t > catch_t
    assert length(call) == pytest.approx((round(tackle.t * 60) + 12) / 60)
    # Within BEND of the record's length, when the tackler can make it.
    timed = done(returned(beat("tackle", at=Spot(x=36.0)), length=9.0))  # the gunners
    hit = next(b for b in timed.beats if isinstance(b, Tackle)).t
    assert 9.0 - 0.2 - BEND <= hit <= 9.0 - 0.2 + BEND
    unnamed = done(returned(beat("tackle", at=Spot(x=20.0))))
    assert len(next(b for b in unnamed.beats if isinstance(b, Tackle)).by) == 2
    score = done(returned(beat("touchdown", at=Spot(x=-30.0))))
    assert next(b for b in score.beats if isinstance(b, Touchdown)).at[0] == -31
    out = done(returned(beat("outOfBounds", at=Spot(x=30.0))))
    oob = next(b for b in out.beats if isinstance(b, OutOfBounds))
    assert abs(oob.at[1]) > 26 and oob.via  # a cut on a 14 yd return
    assert title(p, "punt") == "punt return: tackled, 8 yd"


def test_a_short_return_with_time_to_spare_runs_across_toward_its_tackler() -> None:
    # Hit where he caught it, by a gunner who is held in his lane till the catch.
    call = done(returned(beat("tackle", at=Spot(x=44.0)), length=9.0))
    tackle = next(b for b in call.beats if isinstance(b, Tackle))
    [gunner] = tackle.by
    lane = next(a for a in call.offense.players if a.slot == gunner).at[1]
    assert gunner in ("G", "G2") and abs(tackle.at[1]) > 3 and tackle.at[1] * lane > 0


def test_a_returner_stripped_on_his_return_is_drawn_as_a_fumble_on_a_run() -> None:
    hit = beat("tackle", who=["cv"], at=Spot(x=38.0))
    p = returned(hit, length=10.0).model_copy(
        update={"beats": [*returned(hit).beats, beat("fumble", who=["cv"], how="lost")]}
    )
    call = done(p)
    assert [b.kind for b in call.beats] == ["punt", "fielded", "tackle", "fumble"]
    tackle = next(b for b in call.beats if isinstance(b, Tackle))
    loose = next(b for b in call.beats if isinstance(b, Fumble))
    assert loose.by == slot_of(p, "cv") and 1.8 <= math.dist(loose.lands, tackle.at) <= 2.6
    assert loose.t > tackle.t and length(call) == pytest.approx(loose.t + 0.2, abs=0.02)
    # The record's time after the hit is the scramble for it, up to KICK_SCRAMBLE.
    assert loose.t - tackle.t <= KICK_SCRAMBLE + 0.01


def test_a_muffed_punt_comes_off_his_hands_and_is_fallen_on() -> None:
    muff = beat("muff", who=["pr"])
    for how, who in ((None, ["pr"]), ("lost", ["cv"]), ("lost", []), ("outOfBounds", [])):
        p = returned(beat("fumble", who=who, how=how), length=11.0)
        p = p.model_copy(update={"beats": [p.beats[0], muff, p.beats[2]]})
        call = done(p)
        assert [b.kind for b in call.beats] == ["punt", "muff", "fumble"]
        kicked = next(b for b in call.beats if isinstance(b, Punt))
        muffed = next(b for b in call.beats if isinstance(b, Muff))
        loose = next(b for b in call.beats if isinstance(b, Fumble))
        assert muffed.by == "PR" and muffed.at == kicked.at and loose.t > muffed.t
        if how == "outOfBounds":
            assert loose.by is None and abs(loose.lands[1]) > 26
        else:
            assert 2.0 <= math.dist(loose.lands, muffed.at) <= 5.0 + 1e-6
            want = slot_of(p, "cv") if who == ["cv"] else "PR" if how is None else None
            assert loose.by == want if want else loose.by in ("G", "G2")
        assert length(call) == pytest.approx(loose.t + 0.2, abs=0.02)
        word = {None: "kept", "lost": "lost", "outOfBounds": "out of bounds"}[how]
        assert call.title == f"punt: muffed, {word}"


def test_a_muff_he_picks_up_is_run_back_from_where_he_got_it_to_the_record_s_end() -> None:
    def picked(end: PartialBeat) -> PartialCall:
        p = returned(end, length=10.0)
        mine = beat("fumble", who=["pr"])
        return p.model_copy(update={"beats": [p.beats[0], beat("muff", who=["pr"]), mine, end]})

    p = picked(beat("tackle", who=["cv"], at=Spot(x=36.0)))
    call = done(p)
    assert not problems(call)
    assert [b.kind for b in call.beats] == ["punt", "muff", "fumble", "tackle"]
    muffed = next(b for b in call.beats if isinstance(b, Muff))
    loose = next(b for b in call.beats if isinstance(b, Fumble))
    tackle = next(b for b in call.beats if isinstance(b, Tackle))
    assert loose.by == "PR" and 2.0 <= math.dist(loose.lands, muffed.at) <= 5.0 + 1e-6
    assert muffed.t < loose.t < tackle.t and tackle.at[0] == 36.0
    assert tackle.by == [slot_of(p, "cv")]
    assert length(call) == pytest.approx(tackle.t + 0.2, abs=0.02)
    assert call.title == "punt: muffed, picked up and tackled, 8 yd"
    # Run out of bounds, it came down toward that sideline.
    out = done(picked(beat("outOfBounds", at=Spot(x=40.0))))
    kicked = next(b for b in out.beats if isinstance(b, Punt))
    gone = next(b for b in out.beats if isinstance(b, OutOfBounds))
    assert not problems(out) and abs(kicked.at[1]) > 10 and abs(gone.at[1]) > 26


def test_a_fumbled_snap_rolls_back_off_him_and_is_fallen_on() -> None:
    for gun in (True, False):
        for how, who in ((None, []), ("lost", []), ("lost", ["mlb"])):
            muff = beat("muff", who=["qb"])
            p = partial(muff, beat("fumble", who=who, how=how), length=3.5, players=ALL_22,
                        look=Look(formation="shotgun" if gun else "under center"))  # fmt: skip
            call = done(p)
            assert [b.kind for b in call.beats] == ["muff", "fumble"]
            muffed = next(b for b in call.beats if isinstance(b, Muff))
            loose = next(b for b in call.beats if isinstance(b, Fumble))
            qb = next(a for a in call.offense.players if a.slot == "QB")
            assert muffed.by == "QB" and muffed.at == qb.at
            # In the shotgun the snap's flight; under center as he takes it.
            want = round(5 / 14 * 60) / 60 if gun else 8 / 60
            assert muffed.t == pytest.approx(want, abs=0.02)
            assert 1.0 <= math.dist(loose.lands, qb.at) <= 3.0 + 1e-6
            assert loose.lands[0] < qb.at[0]  # back, away from the line
            if how is None:
                assert loose.by == "QB"
            elif who:
                assert loose.by == slot_of(p, "mlb")
            else:
                assert loose.by in {a.slot for a in call.defense.players}
            assert loose.t - muffed.t <= SNAP_SCRAMBLE + 0.01
            assert length(call) == pytest.approx(loose.t + 0.2, abs=0.02)
            word = "kept" if how is None else "lost"
            assert call.title == f"fumbled snap: {word}"


def kicked_off(*after: PartialBeat, x: float | None = 65.0, **over: Any) -> PartialCall:
    kick_ = beat("kickoff", who=["k"], at=Spot(x=x))
    base: dict[str, Any] = {"concept": "kickoff", "down": None, "distance": None, "yardline": 35}
    people = [PartialPlayer(person="k", unit="offense", pos="K"),
              PartialPlayer(person="cv", unit="offense", pos="CB"),
              PartialPlayer(person="kr", unit="defense", pos="WR")]  # fmt: skip
    return partial(kick_, *after, players=people, **(base | over))


def test_an_onside_kick_rolls_to_the_record_s_distance_and_is_fallen_on() -> None:
    for seed in ("a", "b", "c"):
        for how, who in (("lost", []), (None, []), (None, ["cv"])):
            p = kicked_off(beat("fumble", who=who, how=how), x=10.0, length=3.0)
            call = done(p, seed=seed)
            assert [b.kind for b in call.beats] == ["kickoff", "fumble"]
            kick_ = next(b for b in call.beats if isinstance(b, Kickoff))
            loose = next(b for b in call.beats if isinstance(b, Fumble))
            assert kick_.at[0] == 10 and loose.lands == kick_.at
            assert 6 <= abs(kick_.at[1]) <= 16  # toward a sideline
            ours = {a.slot for a in call.offense.players}
            if who:
                assert loose.by == slot_of(p, "cv", seed)
            else:
                assert (loose.by in ours) == (how is None)
            # Still once it has rolled there; then the scramble, to the record's whistle.
            still = (6 + round(math.dist(TEE, kick_.at) / 11 * 60)) / 60
            assert loose.t >= still + 0.3 - 0.01
            assert length(call) == pytest.approx(max(3.0, loose.t + 0.2), abs=0.02)
            # The hands team is all up.
            assert max(a.at[0] for a in call.defense.players) <= 34
            assert title(p, "kickoff") == "onside kick: recovered by " + (
                "the receivers, 10 yd" if how else "the kicking team, 10 yd"
            )


def test_a_kickoff_comes_down_where_the_record_says_and_ends_as_it_did() -> None:
    fair = done(kicked_off(beat("fairCatch", who=["kr"]), x=60.0))
    kick_ = next(b for b in fair.beats if isinstance(b, Kickoff))
    assert fair.offense.formation == "kickoff" and kick_.by == "K" and kick_.at[0] == 60
    assert slot_of(kicked_off(beat("fairCatch", who=["kr"])), "kr") == "KR"
    flight = math.dist(TEE, kick_.at) / 15 * 60  # a sky kick
    assert length(fair) == pytest.approx((round(kick_.t * 60) + round(flight) + 12) / 60)
    assert fair.situation.yardline == 35 and fair.situation.hash == 0
    for seed in ("a", "b", "c", "d", "e", "f"):  # caught in the end zone and downed, or through
        tb = done(kicked_off(beat("dead", how="touchback")), seed=seed)
        dead = next(b for b in tb.beats if isinstance(b, Dead))
        assert dead.how == "touchback" and dead.at[0] > 65
        assert dead.by in ("KR", None) and (dead.by is None) == (dead.at[0] > 75)
    out = done(kicked_off(beat("dead", how="outOfBounds"), x=None))
    assert abs(next(b for b in out.beats if isinstance(b, Dead)).at[1]) > 160 / 6
    back = kicked_off(beat("fielded", who=["kr"]), beat("tackle", who=["cv"], at=Spot(x=41.0)))
    tackle = next(b for b in done(back).beats if isinstance(b, Tackle))
    assert tackle.at[0] == 41 and tackle.by == [slot_of(back, "cv")]
    assert title(back, "kickoff") == "kickoff return: tackled, 24 yd"
    assert title(kicked_off(beat("dead", how="touchback")), "kickoff") == "kickoff: touchback"
    jobs = done(back).assignments
    assert jobs["K"].kind == "kick" and jobs["KR"].kind == "return"
    assert sum(j.kind == "cover" for j in jobs.values()) == 10


def test_a_chain_runs_on_from_the_hit_each_beat_timed_after_the_last() -> None:
    # A catch, hit and stripped; his own back falls on it and is hit by nobody (a stumble),
    # it comes out again, the defense scoops it up and runs it in.
    caught = PASS.model_copy(
        update={
            "beats": [*PASS.beats[:2], beat("tackle", who=["cb1"], at=Spot(x=13))],
            "chain": [
                beat("fumble", who=["rb"]),
                beat("tackle", at=Spot(x=16)),
                beat("fumble", who=["ss"], how="lost"),
                beat("touchdown"),
            ],
            "length": 6.0,
        }
    )
    out = complete(caught, Styles(), "game:101")
    call = out.call
    assert problems(call) == [], problems(call)
    slot = {who: s for s, who in out.people.items()}
    hit = call.beats[-1]
    assert isinstance(hit, Tackle) and hit.by == [slot["cb1"]]
    loose, stumble, again, scored = call.chain
    assert isinstance(loose, Fumble) and loose.by == slot["rb"] and loose.t > hit.t
    assert isinstance(stumble, Tackle) and stumble.by == [] and stumble.t > loose.t
    assert stumble.at[0] == pytest.approx(16)
    assert any(f.kind == "stumble" and f.by == slot["rb"] and f.end is None for f in call.failures)
    assert isinstance(again, Fumble) and again.by == slot["ss"] and again.t > stumble.t
    assert isinstance(scored, Touchdown) and scored.at[0] < -35  # back past the offense's goal
    assert length(call) == pytest.approx((round(scored.t * 60) + 45 - 45 + 6) / 60, abs=1 / 60)
    assert any("the chain runs" in n for n in out.notes)  # longer than the record's 6 s
    # Pitched first: the catch's run is cut where he pitched it, nobody on him.
    pitched = PASS.model_copy(
        update={
            "beats": [*PASS.beats[:2], beat("tackle", at=Spot(x=13))],
            "chain": [beat("lateral", who=["rb"]), beat("tackle", who=["mlb"])],
        }
    )
    out = complete(pitched, Styles(), "game:101")
    call, slot = out.call, {who: s for s, who in out.people.items()}
    assert problems(call) == []
    cut = call.beats[-1]
    assert isinstance(cut, Tackle) and cut.by == []
    lateral, end = call.chain
    assert isinstance(lateral, Lateral) and lateral.by == slot["z"] and lateral.to == slot["rb"]
    assert isinstance(end, Tackle) and end.by == [slot["mlb"]] and end.t > lateral.t


def test_a_long_snap_bobbled_is_gathered_in_then_punted_later() -> None:
    people = [PartialPlayer(person="p", unit="offense", pos="P"),
              PartialPlayer(person="pr", unit="defense", pos="WR")]  # fmt: skip
    kick = {"players": people, "concept": "punt", "down": 4, "yardline": 30, "hash": 0.0}
    plain = done(
        partial(beat("punt", who=["p"], at=Spot(x=45)), beat("fairCatch", who=["pr"]), **kick)
    )
    bobbled = done(partial(beat("bobble", who=["p"]), beat("punt", who=["p"], at=Spot(x=45)),
                           beat("fairCatch", who=["pr"]), **kick))  # fmt: skip
    bobble, punt = bobbled.beats[:2]
    assert isinstance(bobble, Bobble) and bobble.by == "P" and isinstance(punt, Punt)
    assert bobble.gathered > bobble.t and punt.t >= bobble.gathered + 0.9 - 0.01
    assert punt.t >= next(b for b in plain.beats if isinstance(b, Punt)).t


def test_the_receivers_run_a_pattern_round_the_targets_charted_route() -> None:
    dig = partial(
        beat("throw", t=2.0, who=["z"], at=Spot(x=11, lane="middle")),
        beat("catch", who=["z"]),
        beat("tackle", who=["lb1"], at=Spot(x=13, lane="middle")),
        players=ALL_22, dropback=True, route="IN/DIG",
    )  # fmt: skip
    for seed in ("a", "b", "c", "d"):
        out = complete(dig, Styles(), seed)
        call = out.call
        assert not any("can't reach" in n for n in out.notes), out.notes
        assert call.offense.pattern is not None
        pattern = calls.PATTERNS[call.offense.pattern]
        assert "IN/DIG" in pattern.near + pattern.far
        target = next(b for b in call.beats if isinstance(b, Throw)).to
        z = next(a for a in call.offense.players if a.slot == target)
        assert abs(z.at[1]) >= 6.0  # tightened, never inside his minimum split
        others = [a.slot for a in call.offense.players if a.pos == "WR" and a.slot != target]
        assert others and all(call.assignments[s].kind == "route" for s in others)


def test_play_action_fakes_to_a_back_who_carries_it_on_then_the_passer_sets_and_throws() -> None:
    def faked(concept: str, t: float, formation: QbLocation = "under center") -> Completed:
        throw = beat("throw", t=t, who=["z"], at=Spot(x=12, lane="left"))
        p = PASS.model_copy(update={"concept": concept, "look": Look(formation=formation)})
        return complete(p.model_copy(update={"beats": [throw, *PASS.beats[1:]]}), Styles(), "a")

    out = faked("play action", 2.6)
    qb = out.call.qb
    assert qb is not None and qb.fake is not None and problems(out.call) == []
    back = out.call.assignments[qb.fake.to]
    assert back.kind == "route"  # through the line and out, not blocking
    assert qb.fake.t < qb.fake.kept < qb.t <= 2.6 - 0.35
    # An RPO rides it a moment and throws quick; play action that quick has no time.
    rpo = faked("rpo", 1.1, "shotgun")
    assert rpo.call.qb is not None and rpo.call.qb.fake is not None
    quick = faked("play action", 0.9)
    assert quick.call.qb is not None and quick.call.qb.fake is None
    assert any("no time for the fake" in n for n in quick.notes)


def test_play_action_after_a_bobble_fakes_once_he_has_gathered_it() -> None:
    throw = beat("throw", t=3.2, who=["z"], at=Spot(x=12, lane="left"))
    bobble = beat("bobble", who=["qb"])
    p = PASS.model_copy(
        update={
            "concept": "play action",
            "look": Look(formation="under center"),
            "beats": [bobble, throw, *PASS.beats[1:]],
        }
    )
    call = done(p)
    got = next(b for b in call.beats if isinstance(b, Bobble))
    qb = call.qb
    assert qb is not None and qb.fake is not None and problems(call) == []
    assert qb.fake.t - 22 / 60 >= got.gathered + 0.3 - 0.02


def test_a_filled_set_never_empties_a_backfield_the_record_charts() -> None:
    p = PASS.model_copy(update={"look": Look(formation="under center", backfield=1)})
    styles = Styles(offense={"off.set|early|pass": {"empty": 10}})
    for seed in ("a", "b", "c"):
        call = complete(p, styles, seed).call
        assert any(a.pos == "RB" for a in call.offense.players)


def test_a_screen_lets_rushers_by_and_three_linemen_lead_the_catch() -> None:
    screen = [beat("throw", t=1.8, who=["z"], at=Spot(x=-2, lane="left")), *PASS.beats[1:]]
    p = PASS.model_copy(update={"concept": "screen", "beats": screen})
    call = done(p)
    throw = next(b for b in call.beats if isinstance(b, Throw))
    leads = [j for j in call.assignments.values() if j.kind == "protect" and j.release]
    assert len(leads) == 3
    for j in leads:
        assert j.kind == "protect" and j.lead is not None and j.release is not None
        assert j.release <= throw.t - 0.7 + 1e-9 and j.lead[0] > throw.at[0]


def test_an_rpo_handed_off_has_its_receivers_run_the_pass_it_read_away_from() -> None:
    call = done(RUN.model_copy(update={"concept": "rpo"}))
    assert call.offense.pattern is not None
    wrs = [a.slot for a in call.offense.players if a.pos == "WR"]
    assert wrs and all(call.assignments[s].kind == "route" for s in wrs)
    stalks = [
        s
        for s in wrs
        if call.assignments[s].model_dump() == {"kind": "route", "path": [(5.0, 0.0)]}
    ]
    assert len(stalks) < len(wrs)


def test_power_pulls_the_backside_guard_counter_jabs_and_a_draw_hands_off_late() -> None:
    def ran(concept: str) -> PlayCall:
        return done(RUN.model_copy(update={"concept": concept}))

    plain = next(b for b in ran("inside zone").beats if isinstance(b, Handoff))
    power = ran("power")
    guard = power.assignments["LG"]  # the hole is to the right: the left guard pulls
    assert guard.kind == "block" and guard.pull is not None and guard.on in ("MLB", "WLB", "SLB")
    counter = ran("counter")
    mesh = next(j for j in counter.assignments.values() if j.kind == "mesh")
    assert mesh.kind == "mesh" and mesh.jab is not None
    draw = next(b for b in ran("draw").beats if isinstance(b, Handoff))
    assert draw.t > plain.t + 0.3 and draw.at[0] <= -5.2
    assert {x.kind for x in power.likely} == {"pancake", "pullerMisses"}


def test_play_action_to_the_only_back_fakes_to_him_and_he_goes_out_from_the_mesh() -> None:
    throw = beat("throw", t=2.6, who=["rb"], at=Spot(x=6, lane="right"))
    p = PASS.model_copy(
        update={
            "concept": "play action",
            "look": Look(formation="under center"),
            "beats": [throw, beat("catch", who=["rb"]), beat("tackle", who=["mlb"], at=Spot(x=9))],
        }
    )
    out = complete(p, Styles(), "a")
    rb = slot_of(p, "rb", "a")
    qb = out.call.qb
    assert qb is not None and qb.fake is not None and qb.fake.to == rb
    assert problems(out.call) == [] and not any("reach" in n for n in out.notes)


def test_a_zone_man_who_would_meet_the_runner_too_soon_lines_up_and_drops_further_off() -> None:
    call = done(partial(
        beat("handoff", who=["rb"]), beat("tackle", who=["mlb"], at=Spot(x=14, lane="right")),
        players=ALL_22, dropback=False, gap="tackle", length=6.0,
    ))  # fmt: skip
    tackle = next(b for b in call.beats if isinstance(b, Tackle))
    zone = [s for s, j in call.assignments.items() if isinstance(j, Zone) and s not in tackle.by]
    corner = next(s for s in zone if s.startswith("CB"))
    # Put a corner on the runner's way, 7 yd deep, as if lined up there: far too soon.
    there = (7.0, tackle.at[1] * 0.5)
    players = [
        a.model_copy(update={"at": (6.0, there[1])}) if a.slot == corner else a
        for a in call.defense.players
    ]
    put = call.model_copy(
        update={
            "assignments": call.assignments | {corner: Zone(at=there)},
            "defense": call.defense.model_copy(update={"players": players}),
        }
    )
    out = shade(put)
    spot = out.assignments[corner]
    assert isinstance(spot, Zone)
    moved = (spot.at[0] - there[0], spot.at[1] - there[1])
    assert 0 < math.hypot(*moved) <= SHADE_MAX + 1e-6
    assert spot.at[0] >= there[0]  # never shallower...
    assert spot.at[0] <= SHADE_UNDER  # ...and an underneath man stays under the deep men
    set_ = next(a for a in out.defense.players if a.slot == corner).at
    assert set_ == pytest.approx((6.0 + moved[0], there[1] + moved[1]), abs=0.02)  # lines up so
    # The record's tackler is never moved.
    assert out.assignments[tackle.by[0]] == call.assignments[tackle.by[0]]
    # A down whose ball comes loose is left alone (the open field does not draw it).
    loose = Fumble(t=tackle.t + 1, lands=tackle.at)
    fumbled = put.model_copy(update={"beats": [*put.beats, loose]})
    assert shade(fumbled) == fumbled


def test_nobody_lines_up_out_of_bounds_by_either_goal_line() -> None:
    goal = partial(beat("handoff", who=["rb"]), beat("touchdown", who=["rb"]), players=ALL_22,
                   dropback=False, gap="guard", yardline=99, distance=1)  # fmt: skip
    for call in (done(goal), done(punted(beat("fairCatch", who=["pr"]), yardline=4))):
        ahead, behind = 110 - call.situation.yardline, -(call.situation.yardline + 10)
        for a in [*call.offense.players, *call.defense.players]:
            assert behind < a.at[0] < ahead, (call.id, a.slot, a.at)
    # A man past an end line or a sideline is a call that can't be drawn.
    run = done(RUN)
    fs = next(a for a in run.defense.players if a.slot == "FS")
    for at in ((110.0 - run.situation.yardline, 0.0), (fs.at[0], 30.0)):
        moved = [a.model_copy(update={"at": at}) if a is fs else a for a in run.defense.players]
        bad = run.model_copy(update={"defense": run.defense.model_copy(update={"players": moved})})
        assert "FS lines up out of bounds" in problems(bad)
