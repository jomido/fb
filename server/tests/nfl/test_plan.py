"""A game's downs drawn in order: the ball chained across the field, and the
clock run for as long as each down is drawn."""

from typing import Any

import pytest

from fb.nfl import build, capture, transform
from fb.nfl.call import Fumble, Handoff, OutOfBounds, PlayCall, Tackle
from fb.nfl.complete import Styles
from fb.nfl.evidence import HASH
from fb.nfl.models import Franchise
from fb.nfl.plan import Planned, plan_game
from fb.nfl.timeline import PlayMoment, SnapMoment
from tests.nfl.fixtures import FRANCHISES, GAME, pbp_rows, schedule_row, timeline
from tests.nfl.test_evidence import LB, QB, RB, ROSTER, WR, row


def plan(*rows: dict[str, Any], seed: str = "g") -> list[Planned]:
    numbered = [r | {"play_id": float(i + 1)} for i, r in enumerate(rows)]
    warnings: list[str] = []
    out = plan_game(numbered, list(ROSTER.values()), lambda o, d: Styles(), seed, warnings)
    assert warnings == []
    return [out[i + 1] for i in range(len(rows)) if i + 1 in out]


def call(p: Planned) -> PlayCall:
    return p.done.call


def end_y(c: PlayCall) -> float:
    return next(b.at[1] for b in c.beats if isinstance(b, (Tackle, OutOfBounds)))


RUN = {"rusher_player_id": RB, "yards_gained": 4.0, "run_location": "left",
       "solo_tackle_1_player_id": LB}  # fmt: skip
OUT_RIGHT = {"rusher_player_id": RB, "yards_gained": 6.0, "run_location": "right",
             "out_of_bounds": 1.0}  # fmt: skip
MISS = {"play_type": "pass", "play_type_nfl": "PASS", "passer_player_id": QB,
        "receiver_player_id": WR, "incomplete_pass": 1.0, "air_yards": 12.0,
        "pass_location": "right"}  # fmt: skip
TIMEOUT = {"play_type": "no_play", "play_type_nfl": "TIMEOUT", "timeout": 1.0}
PUNT = {"play_type": "punt", "play_type_nfl": "PUNT", "punt_fair_catch": 1.0}


def test_the_next_snap_starts_where_the_last_play_ended_inside_the_hashes() -> None:
    first, second = plan(row(**RUN), row(**RUN))
    a = call(first)
    want = max(-HASH, min(HASH, a.situation.hash + end_y(a)))
    assert call(second).situation.hash == pytest.approx(want, abs=0.01)
    assert "situation.hash" not in call(second).facts  # chained, not recorded


def test_out_of_bounds_goes_to_that_sides_hash_and_an_incompletion_stays() -> None:
    _, after_out, after_miss = plan(row(**OUT_RIGHT), row(**MISS), row(**RUN))
    assert call(after_out).situation.hash == HASH
    assert call(after_miss).situation.hash == HASH


def test_after_a_fumble_kept_the_ball_is_where_it_was_fallen_on_or_went_out() -> None:
    loose = RUN | {"fumble": 1.0, "fumbled_1_player_id": RB}
    kept, after = plan(row(**loose, fumble_recovery_1_player_id=RB), row(**RUN))
    lands = next(b.lands for b in call(kept).beats if isinstance(b, Fumble))
    want = max(-HASH, min(HASH, call(kept).situation.hash + lands[1]))
    assert call(after).situation.hash == pytest.approx(want, abs=0.01)
    gone, after_out = plan(row(**loose, fumble_out_of_bounds=1.0), row(**RUN))
    out = next(b for b in call(gone).beats if isinstance(b, Fumble))
    assert out.by is None and call(after_out).situation.hash == (
        HASH if out.lands[1] > 0 else -HASH
    )


def test_after_a_fumble_run_back_the_ball_is_where_the_return_ended() -> None:
    loose = RUN | {"fumble": 1.0, "fumbled_1_player_id": RB, "fumble_lost": 1.0,
                   "fumble_recovery_1_player_id": LB, "fumble_recovery_1_team": "CHI",
                   "fumble_recovery_1_yards": 15.0, "solo_tackle_1_team": "CHI"}  # fmt: skip
    lost, after = plan(row(**loose), row(**RUN, posteam="CHI", defteam="LV"))
    back = [b for b in call(lost).beats if isinstance(b, Tackle)][-1]
    want = max(-HASH, min(HASH, call(lost).situation.hash + back.at[1]))
    assert call(after).situation.hash == pytest.approx(-want, abs=0.01)  # seen from CHI


def test_after_a_muffed_punt_the_ball_is_where_it_was_fallen_on() -> None:
    muff = {"play_type": "punt", "play_type_nfl": "PUNT", "punter_player_id": QB,
            "kick_distance": 44.0, "return_yards": 0.0, "fumble": 1.0,
            "punt_returner_player_id": LB, "fumbled_1_player_id": LB,
            "fumble_recovery_1_player_id": LB}  # fmt: skip
    kept, after = plan(row(**muff), row(**RUN, posteam="CHI", defteam="LV"))
    lands = next(b.lands for b in call(kept).beats if isinstance(b, Fumble))
    want = max(-HASH, min(HASH, call(kept).situation.hash + lands[1]))
    assert call(after).situation.hash == pytest.approx(-want, abs=0.01)  # seen from CHI


def test_after_an_onside_kick_the_ball_is_where_it_was_fallen_on() -> None:
    # The record's posteam (LV) receives, and keeps it.
    onside = {"play_type": "kickoff", "play_type_nfl": "KICK_OFF", "down": None,
              "ydstogo": None, "yardline_100": 35.0, "kick_distance": 10.0,
              "kicker_player_id": LB}  # fmt: skip
    kicked, after = plan(row(**onside), row(**RUN))
    lands = next(b.lands for b in call(kicked).beats if isinstance(b, Fumble))
    want = max(-HASH, min(HASH, call(kicked).situation.hash + lands[1]))
    assert call(after).situation.hash == pytest.approx(-want, abs=0.01)  # seen from LV


def test_a_change_of_possession_sees_the_spot_from_the_other_side() -> None:
    _, theirs = plan(row(**OUT_RIGHT), row(**RUN, posteam="CHI", defteam="LV"))
    assert call(theirs).situation.hash == -HASH


def test_a_timeout_keeps_the_ball_where_it_was() -> None:
    _, after = plan(row(**OUT_RIGHT), row(**TIMEOUT), row(**RUN))
    assert call(after).situation.hash == HASH


def test_a_kick_breaks_the_chain_and_a_charted_hash_always_wins() -> None:
    seen = set()
    for seed in range(12):
        rows = [row(**OUT_RIGHT), row(**PUNT), row(**RUN)]
        seen.add(call(plan(*rows, seed=f"g{seed}")[2]).situation.hash)  # the run
    assert seen != {HASH}  # completion picks again after a kick
    _, charted = plan(row(**OUT_RIGHT), row(**RUN, ftn_starting_hash="L"))
    assert call(charted).situation.hash == -HASH
    assert "situation.hash" in call(charted).facts


def test_a_down_that_cannot_be_drawn_is_a_warning_not_a_lost_game() -> None:
    warnings: list[str] = []

    def broken(o: str | None, d: str | None) -> Styles:
        raise ValueError("no styles")

    out = plan_game([row(**RUN, play_id=1.0)], [], broken, "g", warnings)
    assert out == {} and warnings == ["play 1: could not be drawn (ValueError: no styles)"]


def test_the_clock_runs_for_as_long_as_an_untimed_down_is_drawn() -> None:
    rows = pbp_rows()
    for r in rows:
        if r["play_type"] in ("run", "pass", "qb_kneel"):
            r.pop("end_clock_time", None)
    game = transform.catalog_game(schedule_row()).model_copy(update={"ref": "r"})
    teams = {k: Franchise(key=k, city=k, nickname=k, abbr=k) for k in FRANCHISES}
    built = build.build(
        game, capture.source_rows(rows, GAME), teams, None, lambda _: ("A Bee", "A. Bee")
    )
    assert isinstance(built, build.Built), built
    assert built.plans, "every down is planned"
    first_run = next(r for r in rows if r["play_type"] == "run")
    planned = built.plans[int(first_run["play_id"])]
    seq = next(i for i, p in enumerate(built.timeline.plays) if p.seq == 2)  # the run at 40 s
    whistle = next(m for m in built.timeline.moments if isinstance(m, PlayMoment) and m.play == seq)
    assert whistle.at == pytest.approx(40.0 + planned.length)
    assert planned.length != build.DEFAULT_PLAY


def test_each_down_goes_out_with_its_call_and_its_players_by_ref() -> None:
    t = timeline(undrawn=True)
    refs = {p.ref for p in t.roster}
    snaps = {m.play: m for m in t.moments if isinstance(m, SnapMoment)}
    calls = {i: m.call for i, m in snaps.items() if m.call is not None}
    downs = [i for i, p in enumerate(t.plays) if p.kind in ("rush", "pass", "sack")]
    assert downs and all(i in calls for i in downs)
    for i in downs:
        assert calls[i].id == str(t.plays[i].seq)
    # A squib kickoff is snapped, but not drawn: the field marks how long the ball was
    # live. The rest are drawn from the kicking side.
    kickoffs = [i for i, p in enumerate(t.plays) if p.kind == "kick_off"]
    squibs = [i for i in kickoffs if i not in calls]
    assert squibs and all(i in snaps and snaps[i].live > 0 for i in squibs)
    drawn = [calls[i] for i in kickoffs if i in calls]
    assert drawn and all(c.concept == "kickoff" for c in drawn)
    # An extra point is drawn: the kick unit, and the ball to the posts.
    tries = [i for i, p in enumerate(t.plays) if p.kind == "xp_kick"]
    assert tries and all(calls[i].concept == "extra point" for i in tries)
    i, run = next((i, p) for i, p in enumerate(t.plays) if p.seq == 2)
    call = calls[i]
    handoff = next(b for b in call.beats if isinstance(b, Handoff))
    carrier = next(a for a in call.offense.players if a.slot == handoff.to)
    runner = next(r.ref for r in run.players if r.role == "rusher")
    assert carrier.player == runner and carrier.player in refs


def test_after_a_kickoff_the_next_spot_is_seen_from_the_receiving_side() -> None:
    kickoff = {"play_type": "kickoff", "play_type_nfl": "KICK_OFF", "down": None,
               "ydstogo": None, "yardline_100": 35.0, "kick_distance": 65.0,
               "kickoff_returner_player_id": RB, "return_yards": 22.0,
               "solo_tackle_1_player_id": LB}  # fmt: skip
    for seed in ("a", "b", "c"):
        kicked, run = plan(row(**kickoff), row(**RUN), seed=seed)
        y = end_y(call(kicked))  # the kicking team's view: the receivers see it mirrored
        assert call(run).situation.hash == pytest.approx(max(-HASH, min(HASH, -y)))
