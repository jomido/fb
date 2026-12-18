"""Filling a down: only true fills, each named, and nothing the newest source lacks."""

from fb.nfl.contract import partials
from fb.nfl.down import Beat, Down, Look, Man, PartialDown, Spot
from fb.nfl.evidence import HASH
from fb.nfl.fill import MAN_COVERAGES, Styles, fill
from fb.nfl.tendencies import ERA

REFS = {f"p{i}": f"r{i}" for i in range(1, 30)}
BUILDS = {"": (74, 240), "QB": (75, 220), "OL": (77, 310), "G": (76, 315)}
STYLES = Styles(league=ERA)


def season_of(p: PartialDown) -> int:
    """Old enough for every fill when the record names few men, else the newest."""
    return 2010 if len(p.players) < 22 else 2023


def made(p: PartialDown, season: int | None = None, chained: float | None = None) -> Down:
    return fill(
        p, seq=7, season=season or season_of(p), styles=STYLES, seed="test", refs=REFS,
        builds=BUILDS, chained=chained,
    )  # fmt: skip


def run(**kw: object) -> PartialDown:
    base: dict[str, object] = {
        "id": "1", "down": 1, "distance": 10, "yardline": 30, "dropback": False,
        "players": [Man(person="p1", unit="offense", pos="RB")],
        "beats": [Beat(kind="handoff", who=["p1"]), Beat(kind="tackle", at=Spot(x=4, lane="left"))],
    }  # fmt: skip
    return PartialDown.model_validate(base | kw)


def test_every_real_partial_makes_a_down_of_22_with_its_facts_kept() -> None:
    for p in partials():
        d = made(p)
        assert d.id == "7"
        assert len(d.players) >= 22, p.id
        assert {u: sum(m.unit == u for m in d.players) for u in ("offense", "defense")} == {
            "offense": max(11, sum(m.unit == "offense" for m in p.players)),
            "defense": max(11, sum(m.unit == "defense" for m in p.players)),
        }, p.id
        assert d.hash is not None
        # The record's facts stand: every beat, in order, with its spot where it had one.
        assert [b.kind for b in d.beats] == [b.kind for b in p.beats], p.id
        for was, now in zip(p.beats, d.beats, strict=True):
            if was.at is not None and was.at.x is not None:
                assert now.at == was.at, p.id
            if was.t is not None and was.t >= 0.5:
                assert now.t == was.t, p.id
        for name, value in p.look:
            if value is not None:
                assert getattr(d.look, name) == value, (p.id, name)
        assert d.length is not None or p.wiped or any(b.dead for b in p.beats), p.id


def test_nothing_the_newest_source_lacks_is_filled() -> None:
    for p in partials():
        d = made(p)
        assert d.route == p.route, p.id  # never filled
        for flag in ("out_of_pocket", "throwaway", "drop", "contested", "created"):
            assert getattr(d, flag) == getattr(p, flag), (p.id, flag)
        if not p.dropback:  # rushers, pressure and coverage are charted on dropbacks only
            assert d.look.coverage == p.look.coverage, p.id
            assert d.look.rushers == p.look.rushers, p.id
            assert d.pressure == p.pressure, p.id
        if p.concept in ("punt", "kickoff", "field goal", "extra point"):
            assert d.look == p.look, p.id  # nothing at the snap of a kick
        # Each field filled is named, and only those.
        for name in ("hash", "length", "pressure", "concept"):
            assert (name in d.filled) == (getattr(p, name) != getattr(d, name)), (p.id, name)
        assert ("players" in d.filled) == (len(p.players) < 22), p.id


def test_people_are_refs_and_the_unnamed_are_nobody() -> None:
    for p in partials():
        d = made(p)
        people = {m.person for m in d.players} - {None}
        assert people <= set(REFS.values()), p.id
        for b in [*d.beats, *d.chain]:
            assert set(b.who) <= set(REFS.values()), p.id
        assert len([m for m in d.players if m.person is None]) == max(0, 22 - len(p.players))


def test_the_unnamed_make_up_the_personnel_at_its_open_positions() -> None:
    look = Look(offense_personnel="21", linemen=5, defense_personnel="4-3-4")
    d = made(run(look=look), season=2010)
    off = sorted(str(m.pos) for m in d.players if m.unit == "offense")
    assert off == sorted(["RB", "FB", "TE", "WR", "WR", "QB", "C", "G", "G", "T", "T"])
    defense = sorted(str(m.pos) for m in d.players if m.unit == "defense")
    assert defense == sorted(["DE", "DE", "DT", "DT", "OLB", "OLB", "ILB", "CB", "CB", "FS", "SS"])
    qb = next(m for m in d.players if m.pos == "QB")
    assert (qb.person, qb.height, qb.weight) == (None, 75, 220)  # the position's build
    guard = next(m for m in d.players if m.pos == "G")
    assert guard.weight == 315


def test_personnel_that_cannot_be_eleven_is_shaped_so_it_can() -> None:
    d = made(run(look=Look(offense_personnel="33", linemen=6, defense_personnel="5-5-5")))
    short = made(run(look=Look(defense_personnel="3-2-5")))
    assert short.look.defense_personnel == "3-2-5"  # a man short is a fact
    assert (d.look.offense_personnel, d.look.linemen) == ("31", 6)  # ends go first
    four = made(run(look=Look(offense_personnel="11", linemen=4)))
    assert (four.look.offense_personnel, four.look.linemen) == ("11", 4)  # odd, not bad
    assert d.look.defense_personnel == "4-2-5"
    assert {"look.offense_personnel", "look.defense_personnel"} <= set(d.filled)


def test_the_hash_chains_and_a_kick_or_a_try_goes_in_the_middle() -> None:
    assert made(run(), chained=HASH).hash == HASH
    assert made(run(hash=-HASH), chained=HASH).hash == -HASH  # FTN's is a fact
    punt = run(concept="punt", beats=[Beat(kind="punt", at=Spot(x=44))])
    assert made(punt).hash == 0.0 and made(punt, chained=-HASH).hash == -HASH
    assert made(run(two_point=True), chained=HASH).hash == 0.0
    free = {made(run(id=str(i))).hash for i in range(40)}
    assert free == {-HASH, 0.0, HASH}  # seeded by the play: each the same every time
    assert made(run(id="5")).hash == made(run(id="5")).hash


def test_coverage_is_the_habit_before_2018_on_a_dropback_and_man_follows() -> None:
    sack = run(dropback=True, beats=[Beat(kind="sack", who=[], at=Spot(x=-6))])
    d = made(sack, season=2012)
    assert d.look.coverage is not None and d.look.man == (d.look.coverage in MAN_COVERAGES)
    assert made(sack, season=2019).look.coverage is None  # charted then: an uncharted one stays
    assert made(run(), season=2012).look.coverage is None  # never on a run


def test_a_throw_before_air_yards_gets_a_depth_and_before_participation_a_time() -> None:
    throw = run(
        dropback=True,
        beats=[Beat(kind="throw", who=["p1"]), Beat(kind="incomplete", at=Spot(lane="right"))],
    )
    d = made(throw, season=2004)
    at = d.beats[0].at
    assert at is not None and at.x is not None and d.beats[0].t is not None
    incomplete = d.beats[1].at
    assert incomplete is not None and (incomplete.x, incomplete.lane) == (at.x, "right")
    timed = run(dropback=True, beats=[Beat(kind="throw", t=2.4, at=Spot(x=8, lane="left"))])
    assert made(timed, season=2010).beats[0].t == 2.4  # the record's, kept
    untimed = run(dropback=True, beats=[Beat(kind="throw", at=Spot(x=8, lane="left"))])
    assert made(untimed, season=2019).beats[0].t is None  # participation then: stays missing
    quick = run(dropback=True, beats=[Beat(kind="throw", t=0.1, at=Spot(x=8))])
    assert (made(quick, season=2019).beats[0].t or 0) >= 0.9  # impossible: filled


def test_a_kick_with_no_distance_gets_one_but_not_one_out_of_bounds() -> None:
    punt = made(run(concept="punt", beats=[Beat(kind="punt"), Beat(kind="fairCatch")]))
    assert punt.beats[0].at is not None and 38 <= (punt.beats[0].at.x or 0) <= 50
    out = run(
        concept="kickoff", yardline=35,
        beats=[Beat(kind="kickoff"), Beat(kind="dead", how="outOfBounds")],
    )  # fmt: skip
    assert made(out).beats[0].at is None


def test_an_untimed_down_takes_the_median_of_its_kind() -> None:
    d = made(run(length=None))
    assert d.length is not None and "length" in d.filled
    assert made(run(length=3.3)).length == 3.3
    assert made(run(wiped=True, beats=[Beat(kind="foul")])).length is None  # never timed
