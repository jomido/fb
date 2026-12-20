"""The lab's library: a game's record and the index of its downs."""

from fb.nfl import library
from fb.nfl.wire import PlayOut
from tests.nfl.fixtures import timeline


def play(home: int | None, away: int | None) -> PlayOut:
    return PlayOut(
        seq=1, qtr=1, clock=900, down=1, distance=10, yardline=None, possession="home",
        kind="run", text="", yards=0, scoring=False, home_score=home, away_score=away,
        home_wp=None, players=[],
    )  # fmt: skip


def test_margin_is_the_score_at_the_snap_from_the_offense_side() -> None:
    assert library.margin(None, "home") == 0
    assert library.margin(play(7, 3), "home") == 4
    assert library.margin(play(7, 3), "away") == -4
    assert library.margin(play(None, 3), "home") is None
    assert library.margin(play(7, 3), None) is None


def test_a_record_holds_every_play_and_down_as_sent() -> None:
    t = timeline()
    r = library.game_record(t)
    assert r.game == t.game and r.plays == t.plays and r.roster == t.roster
    assert [d.seq for d in r.downs] == sorted(d.seq for d in r.downs)
    assert {d.seq for d in r.downs} <= {p.seq for p in r.plays}


def test_entries_are_the_downs_the_record_tells_without_their_men() -> None:
    t = timeline(untold=True)
    r = library.game_record(t)
    told = [d for d in r.downs if d.down is not None]
    es = library.entries(r)
    assert len(told) < len(r.downs)  # the fixture has one it cannot tell
    assert [e.seq for e in es] == [d.seq for d in told]
    assert all(e.game == t.game.ref and e.down.players == [] for e in es)
    first = es[0]
    assert first.margin == 0
    by_seq = {p.seq: p for p in r.plays}
    for e in es:
        p = by_seq[e.seq]
        assert (e.qtr, e.clock, e.kind, e.text, e.yards) == (
            p.qtr,
            p.clock,
            p.kind,
            p.text,
            p.yards,
        )
    assert library.index([r, r]) == es + es


def scored(qtr: int | None, clock: int | None, home: int | None, away: int | None) -> PlayOut:
    return play(home, away).model_copy(update={"qtr": qtr, "clock": clock})


def test_scores_are_level_at_the_start_then_each_change_then_the_end() -> None:
    r = library.game_record(timeline())
    plays = [
        scored(1, 900, 0, 0),
        scored(1, 525, 3, 0),
        scored(1, 520, 3, 0),  # no change
        scored(None, None, 3, 7),  # no clock: the last one known
        scored(2, 300, None, None),  # no score: nothing
        scored(4, 0, 3, 7),
    ]
    points = library.scores(r.model_copy(update={"plays": plays})).points
    assert [(p.qtr, p.clock, p.home, p.away) for p in points] == [
        (1, 900, 0, 0),
        (1, 525, 3, 0),
        (1, 520, 3, 7),
        (4, 0, 3, 7),
    ]


def test_a_game_scored_at_its_whistle_ends_once() -> None:
    r = library.game_record(timeline())
    plays = [scored(1, 900, 0, 0), scored(5, 3, 3, 0)]
    points = library.scores(r.model_copy(update={"plays": plays})).points
    assert [(p.qtr, p.clock, p.home) for p in points] == [(1, 900, 0), (5, 3, 3)]
    assert library.scores(r).points[0].home == 0
