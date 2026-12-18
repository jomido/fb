"""A game's downs in order: the hash chained from one snap to the next, and the lengths."""

from fb.nfl import capture, lengths, transform
from fb.nfl.down import Beat, Down, PartialDown, Spot
from fb.nfl.downs import builds_of, game_downs, next_hash
from fb.nfl.evidence import HASH
from fb.nfl.fill import Styles
from fb.nfl.models import RosterEntry
from tests.nfl.fixtures import GAME, pbp_rows


def ended(*beats: Beat, **kw: object) -> Down:
    return Down.model_validate({"id": "1", "hash": 0.0, "beats": list(beats)} | kw)


def test_the_next_snap_goes_to_the_side_a_down_ends_on() -> None:
    assert next_hash(ended(Beat(kind="tackle", at=Spot(x=3, lane="left")))) == -HASH
    assert next_hash(ended(Beat(kind="outOfBounds", at=Spot(x=9, lane="right")))) == HASH
    # Tackled in the middle, it stays where it was (FTN 2023: right 55%, the middle 24%).
    assert next_hash(ended(Beat(kind="tackle", at=Spot(x=3, lane="middle")), hash=HASH)) == HASH
    for stays in ("incomplete", "spike", "sack", "kneel"):
        assert next_hash(ended(Beat(kind=stays), hash=-HASH)) == -HASH, stays
    assert next_hash(ended(Beat(kind="foul", dead=True), hash=HASH)) == HASH


def test_a_kick_a_fumble_or_a_score_breaks_the_chain() -> None:
    assert next_hash(ended(Beat(kind="touchdown", at=Spot(x=20, lane="left")))) is None
    assert next_hash(ended(Beat(kind="punt"), Beat(kind="fairCatch"), concept="punt")) is None
    fumble = ended(Beat(kind="tackle", at=Spot(x=2, lane="left")), Beat(kind="fumble"))
    assert next_hash(fumble) is None
    chained = ended(Beat(kind="tackle", at=Spot(x=2, lane="left")), chain=[Beat(kind="lateral")])
    assert next_hash(chained) is None


def test_a_game_makes_a_down_for_every_snap_it_can_tell_in_order() -> None:
    rows = capture.source_rows(pbp_rows(), GAME)
    plays = [transform.play(r, i) for i, r in enumerate(rows)]
    people = {str(v) for r in rows for k, v in r.items() if k.endswith("_player_id") and v}
    refs = {pid: f"p{i}" for i, pid in enumerate(sorted(people))}
    missed: list[str] = []
    downs = game_downs(
        rows, [], lambda _o, _d: Styles(), seed=GAME, season=2019, refs=refs,
        seqs={p.play_id: p.seq for p in plays}, missed=missed,
    )  # fmt: skip
    assert downs and not missed
    for play_id, d in downs.items():
        assert d.id == str(next(p.seq for p in plays if p.play_id == play_id))
        assert d.hash is not None and "hash" in d.filled  # 2019: no FTN
        assert len(d.players) >= 22
        assert all(w.startswith("p") for b in d.beats for w in b.who)
    again = game_downs(
        rows, [], lambda _o, _d: Styles(), seed=GAME, season=2019, refs=refs,
        seqs={p.play_id: p.seq for p in plays},
    )  # fmt: skip
    assert again == downs  # seeded by the game: the same every build


def test_the_unnamed_are_built_like_the_game_rosters_men() -> None:
    def entry(pid: str, pos: str, h: int, w: int) -> RosterEntry:
        return RosterEntry(season=2019, franchise="LV", person_id=pid, position=pos, number=1,
                           height=h, weight=w)  # fmt: skip

    builds = builds_of(
        [entry("a", "G", 76, 310), entry("b", "G", 78, 320), entry("c", "QB", 75, 220)]
    )
    assert builds["G"] == (77, 315) and builds["OL"] == (77, 315)
    assert builds["QB"] == (75, 220) and builds[""] == (76, 310)


def test_an_untimed_down_takes_the_median_of_timed_downs_like_it() -> None:
    def down(*beats: Beat, length: float | None = None, **kw: object) -> PartialDown:
        return PartialDown.model_validate({"id": "1", "beats": list(beats), "length": length} | kw)

    timed = [
        *(down(Beat(kind="tackle", at=Spot(x=3)), length=t) for t in (4.0, 4.2, 4.4) * 10),
        *(down(Beat(kind="tackle", at=Spot(x=45)), length=t) for t in (9.0,) * 30),
        *(down(Beat(kind="kneel", at=Spot(x=-1)), length=0.8, concept="kneel") for _ in range(30)),
        down(Beat(kind="sack", at=Spot(x=-7)), length=6.0),  # too few for a median of its own
    ]
    table = lengths.measure(timed)
    assert lengths.kind(timed[0]) == "run" and lengths.bucket(timed[0]) == "0..5"
    assert lengths.length_of(down(Beat(kind="tackle", at=Spot(x=2))), table) == 4.2
    assert lengths.length_of(down(Beat(kind="tackle", at=Spot(x=60))), table) == 9.0
    assert lengths.length_of(down(Beat(kind="kneel"), concept="kneel"), table) == 0.8
    sack = down(Beat(kind="sack", at=Spot(x=-7)))
    assert lengths.length_of(sack, table) == table["all"]  # no sack median: all downs'


def test_the_length_table_is_measured() -> None:
    assert lengths.LENGTHS.get("kind", {}).get("run"), "lengths.json is missing: run `fb lengths`"
