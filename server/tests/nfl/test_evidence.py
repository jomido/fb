"""A source row to a PartialDown: each kind of down keeps its facts, and only those."""

from typing import Any

from fb.nfl.down import PartialDown
from fb.nfl.evidence import HASH, Skip, partial
from fb.nfl.models import RosterEntry

QB, RB, WR, LB, CB, DE = (f"00-000000{n}" for n in range(1, 7))
ROSTER = {
    pid: RosterEntry(season=2023, franchise=team, person_id=pid, position=pos, number=n,
                     height=74, weight=wt)
    for n, (pid, team, pos, wt) in enumerate([
        (QB, "LV", "QB", 220), (RB, "LV", "RB", 210), (WR, "LV", "WR", 190),
        (LB, "CHI", "LB", 240), (CB, "CHI", "CB", 190), (DE, "CHI", "DL", 270),
    ])
}  # fmt: skip
T0 = "2023-10-01T17:00:00.000Z"


def row(**over: Any) -> dict[str, Any]:
    return {
        "game_id": "2023_04_LV_CHI", "play_id": 101.0, "posteam": "LV", "defteam": "CHI",
        "down": 2.0, "ydstogo": 7.0, "yardline_100": 65.0, "play_type_nfl": "RUSH",
        "play_type": "run", "time_of_day": T0, "end_clock_time": "2023-10-01T17:00:05.500Z",
    } | over  # fmt: skip


def of(**over: Any) -> PartialDown:
    out = partial(row(**over), ROSTER)
    assert isinstance(out, PartialDown), out
    return out


def kinds(p: PartialDown) -> list[str]:
    return [b.kind for b in p.beats]


def test_a_handoff_run_ends_at_the_yards_gained() -> None:
    p = of(rusher_player_id=RB, yards_gained=6.0, run_location="right", run_gap="tackle",
           solo_tackle_1_player_id=LB)  # fmt: skip
    assert kinds(p) == ["handoff", "tackle"]
    assert p.beats[0].who == [RB]
    tackle = p.beats[1]
    assert tackle.who == [LB] and tackle.at and (tackle.at.x, tackle.at.lane) == (6, "right")
    assert (p.down, p.distance, p.yardline, p.length) == (2, 7, 35, 5.5)
    assert p.dropback is False and p.hash is None and p.gap == "tackle"


def test_a_quarterback_run_has_no_handoff_and_a_touchdown_no_tackler() -> None:
    p = of(rusher_player_id=QB, yards_gained=65.0, touchdown=1.0)
    assert kinds(p) == ["touchdown"]
    assert p.beats[0].at and p.beats[0].at.x == 65


def test_a_completion_throws_catches_and_runs_on() -> None:
    p = of(play_type="pass", play_type_nfl="PASS", passer_player_id=QB,
           receiver_player_id=WR, complete_pass=1.0, air_yards=8.0, yards_gained=13.0,
           pass_location="left", out_of_bounds=1.0, part_time_to_throw=2.4,
           part_route="SLANT", part_was_pressure=False)  # fmt: skip
    assert kinds(p) == ["throw", "catch", "outOfBounds"]
    throw = p.beats[0]
    assert (throw.t, throw.who) == (2.4, [WR])
    assert throw.at and (throw.at.x, throw.at.lane) == (8, "left")
    assert p.beats[2].at and p.beats[2].at.x == 13
    assert (p.dropback, p.route, p.pressure) == (True, "SLANT", False)


def test_an_incompletion_lands_downfield_and_names_the_defender() -> None:
    p = of(play_type="pass", play_type_nfl="PASS", receiver_player_id=WR, air_yards=15.0,
           incomplete_pass=1.0, pass_location="right", pass_defense_1_player_id=CB)  # fmt: skip
    assert kinds(p) == ["throw", "incomplete"]
    assert p.beats[1].who == [CB] and p.beats[1].at and p.beats[1].at.x == 15


def test_an_interception_is_returned_back_toward_the_offense() -> None:
    p = of(play_type="pass", play_type_nfl="INTERCEPTION", receiver_player_id=WR,
           air_yards=20.0, interception=1.0, interception_player_id=CB, return_yards=12.0,
           solo_tackle_1_player_id=WR)  # fmt: skip
    assert kinds(p) == ["throw", "interception", "tackle"]
    assert p.beats[1].who == [CB]
    assert p.beats[2].at and p.beats[2].at.x == 8 and p.beats[2].who == [WR]
    six = of(play_type="pass", play_type_nfl="INTERCEPTION", air_yards=20.0, interception=1.0,
             interception_player_id=CB, return_yards=55.0, touchdown=1.0)  # fmt: skip
    assert kinds(six)[-1] == "touchdown" and six.beats[-1].at and six.beats[-1].at.x == -35


def test_a_sack_and_a_scramble_are_dropbacks() -> None:
    sack = of(play_type="pass", play_type_nfl="SACK", sack=1.0, half_sack_1_player_id=DE,
              half_sack_2_player_id=LB, yards_gained=-7.0, qb_hit_1_player_id=DE)  # fmt: skip
    assert kinds(sack) == ["sack"] and sack.beats[0].who == [DE, LB]
    assert sack.beats[0].at and sack.beats[0].at.x == -7
    assert sack.dropback and sack.qb_hit == [DE]
    run = of(play_type="run", qb_scramble=1.0, rusher_player_id=QB, yards_gained=9.0,
             run_location="left", solo_tackle_1_player_id=CB)  # fmt: skip
    assert kinds(run) == ["scramble", "tackle"] and run.dropback


def test_kneel_and_spike_are_their_own_concepts() -> None:
    kneel = of(play_type="qb_kneel", qb_kneel=1.0, yards_gained=-1.0)
    assert (kinds(kneel), kneel.concept) == (["kneel"], "kneel")
    spike = of(play_type="qb_spike", play_type_nfl="PASS", qb_spike=1.0)
    assert (kinds(spike), spike.concept) == (["spike"], "spike")


def test_a_pre_snap_foul_is_dead_and_a_live_one_wipes_the_play() -> None:
    early = of(play_type="no_play", play_type_nfl="PENALTY", penalty=1.0,
               penalty_type="False Start", penalty_player_id=RB)  # fmt: skip
    foul = early.beats[0]
    assert (kinds(early), foul.dead, foul.foul, foul.who) == (["foul"], True, "false start", [RB])
    assert not early.wiped and early.length is None
    held = of(play_type="no_play", play_type_nfl="PENALTY", penalty=1.0,
              penalty_type="Offensive Holding", penalty_player_id=RB)  # fmt: skip
    assert held.wiped and held.beats[0].dead is False and held.length is None


def test_a_foul_on_a_play_that_counts_follows_it() -> None:
    p = of(rusher_player_id=RB, yards_gained=4.0, penalty=1.0,
           penalty_type="Unnecessary Roughness", penalty_player_id=LB)  # fmt: skip
    assert kinds(p) == ["handoff", "tackle", "foul"]
    assert p.beats[-1].dead is False and p.beats[-1].t is None


def test_a_kick_blocked_and_fallen_on_is_the_block_then_a_lost_fumble() -> None:
    fg = of(play_type="field_goal", play_type_nfl="FIELD_GOAL", field_goal_result="blocked",
            blocked_player_id=DE)  # fmt: skip
    assert kinds(fg) == ["blocked", "fumble"]
    assert fg.beats[0].who == [DE] and fg.beats[1].how == "lost"
    xp = of(play_type="extra_point", play_type_nfl="XP_KICK", extra_point_result="blocked",
            blocked_player_id=DE)  # fmt: skip
    assert kinds(xp) == ["blocked", "fumble"]
    punt = of(play_type="punt", play_type_nfl="PUNT", punt_blocked=1.0, punter_player_id=RB,
              blocked_player_id=DE)  # fmt: skip
    assert kinds(punt) == ["punt", "blocked", "fumble"]
    assert punt.beats[0].who == [RB] and punt.beats[1].who == [DE]


def test_a_direct_snap_fumbled_is_his_and_a_snap_out_over_a_sideline_is_where_play_resumes() -> (
    None
):
    from fb.nfl.evidence import following

    snap = {"aborted_play": 1.0, "fumble": 1.0, "yards_gained": 0.0}
    direct = of(**snap, rusher_player_id=RB, fumbled_1_player_id=RB, fumble_lost=1.0,
                fumble_recovery_1_player_id=DE, fumble_recovery_1_team="CHI")  # fmt: skip
    assert direct.snapped == RB and kinds(direct) == ["muff", "fumble"]
    assert direct.beats[0].who == [RB] and direct.beats[1].how == "lost"
    out = row(**snap, rusher_player_id=QB, fumbled_1_player_id=QB, fumble_out_of_bounds=1.0,
              yardline_100=65.0, qtr=1.0)  # fmt: skip
    nxt = row(yardline_100=67.0, qtr=1.0, play_id=102.0)
    wide = partial(out, ROSTER, following([out, nxt])[0])
    assert isinstance(wide, PartialDown) and wide.snapped is None
    assert kinds(wide) == ["muff", "fumble"] and wide.beats[1].how == "outOfBounds"
    assert wide.beats[1].at and wide.beats[1].at.x == -2.0


def test_a_blocked_kick_run_back_ends_where_the_next_down_starts() -> None:
    from fb.nfl.evidence import following

    fg = row(play_type="field_goal", play_type_nfl="FIELD_GOAL", field_goal_result="blocked",
             blocked_player_id=DE, yardline_100=30.0, qtr=2.0)  # fmt: skip
    # The kicking side tackles: the blocking side ran it back, to its next snap (their 40).
    back = fg | {"solo_tackle_1_player_id": RB, "solo_tackle_1_team": "LV"}
    nxt = row(posteam="CHI", defteam="LV", yardline_100=60.0, qtr=2.0, play_id=102.0)
    assert following([back, nxt]) == [nxt, None]
    ran = partial(back, ROSTER, nxt)
    assert isinstance(ran, PartialDown) and kinds(ran) == ["blocked", "fumble", "tackle"]
    assert ran.beats[1].how == "lost" and ran.beats[2].who == [RB]
    assert ran.beats[2].at and ran.beats[2].at.x == 30.0 - 40.0
    # The blocking side tackles: the kicking side kept it and ran on.
    kept = of(**fg | {"solo_tackle_1_player_id": LB, "solo_tackle_1_team": "CHI"})
    assert kinds(kept) == ["blocked", "fumble", "tackle"] and kept.beats[1].how is None
    scored = of(**fg | {"touchdown": 1.0, "td_team": "CHI"})
    assert kinds(scored)[-1] == "touchdown" and scored.beats[-1].at
    assert scored.beats[-1].at.x == -70.0
    punt = row(play_type="punt", play_type_nfl="PUNT", punt_blocked=1.0, punter_player_id=RB,
               blocked_player_id=DE, safety=1.0, yardline_100=92.0)  # fmt: skip
    safety = partial(punt, ROSTER)
    assert isinstance(safety, PartialDown) and kinds(safety) == ["punt", "blocked", "fumble"]
    assert safety.beats[2].how == "outOfBounds" and safety.beats[2].at
    assert safety.beats[2].at.x == -8.0


def test_a_snap_he_gathers_in_and_then_throws_is_a_bobble_not_a_fumble() -> None:
    def thrown(**over: Any) -> PartialDown | Skip | None:
        r = row(play_type="pass", play_type_nfl="PASS", passer_player_id=QB,
                receiver_player_id=WR, incomplete_pass=1.0, air_yards=12.0,
                part_time_to_throw=2.6, fumble=1.0, fumbled_1_player_id=QB,
                fumble_recovery_1_player_id=QB, fumble_recovery_1_yards=0.0)  # fmt: skip
        return partial(r | over, ROSTER)

    mine = thrown()
    assert isinstance(mine, PartialDown)
    assert kinds(mine) == ["bobble", "throw", "incomplete"] and mine.beats[0].who == [QB]
    snapped = thrown(fumbled_1_player_id="00-0000099")  # the center's snap
    assert isinstance(snapped, PartialDown) and kinds(snapped)[0] == "bobble"
    assert thrown(forced_fumble_player_1_player_id=DE) == Skip("fumble")
    assert thrown(fumble_recovery_1_player_id=DE, fumble_lost=1.0) == Skip("fumble lost")
    # Stripped, gathered in and completed after all: told as a bobble, the stripper on him.
    stripped = thrown(forced_fumble_player_1_player_id=DE, incomplete_pass=0.0,
                      complete_pass=1.0, yards_gained=1.0)  # fmt: skip
    assert isinstance(stripped, PartialDown) and kinds(stripped)[:3] == ["bobble", "throw", "catch"]
    assert DE in stripped.qb_hit
    # Handed off after it: the record does not name him, but he fumbled it and fell on it.
    handed = of(play_type="run", rusher_player_id=RB, yards_gained=5.0, fumble=1.0,
                fumbled_1_player_id=QB, fumble_recovery_1_player_id=QB,
                solo_tackle_1_player_id=LB)  # fmt: skip
    assert kinds(handed) == ["bobble", "handoff", "tackle"] and handed.beats[0].who == [QB]


def test_a_bobble_may_come_before_a_sack_a_keep_or_a_second_fumble() -> None:
    bad = {"fumble": 1.0, "fumbled_1_player_id": "00-0000099", "fumble_recovery_1_player_id": QB,
           "fumble_recovery_1_team": "LV"}  # fmt: skip  # the center's snap, gathered in
    sacked = of(play_type="pass", play_type_nfl="SACK", sack=1.0, sack_player_id=DE,
                passer_player_id=QB, yards_gained=-6.0, **bad)  # fmt: skip
    assert kinds(sacked) == ["bobble", "sack"] and sacked.beats[0].who == [QB]
    # His own snap, then sacked: a fumble of his own on a sack is the sack's, unless the
    # record says the snap was (aborted).
    own = {"fumble": 1.0, "fumbled_1_player_id": QB, "fumble_recovery_1_player_id": QB}
    sack = {"play_type": "pass", "play_type_nfl": "SACK", "sack": 1.0, "sack_player_id": DE,
            "passer_player_id": QB, "yards_gained": -6.0}  # fmt: skip
    assert kinds(of(**sack, **own)) == ["sack", "fumble"]
    assert kinds(of(**sack, **own, aborted_play=1.0)) == ["bobble", "sack"]
    # Kept, and run with: a bobble, then his run.
    kept = of(rusher_player_id=QB, yards_gained=4.0, aborted_play=1.0, solo_tackle_1_player_id=LB,
              **own)  # fmt: skip
    assert kinds(kept) == ["bobble", "tackle"]
    # Then a fumble of the record's second, its fumbler unnamed when he was the first's.
    again = of(**sack, **own, fumble_lost=1.0, fumble_recovery_2_player_id=DE,
               fumble_recovery_2_team="CHI", forced_fumble_player_1_player_id=DE)  # fmt: skip
    assert kinds(again) == ["bobble", "sack", "fumble"]
    assert again.beats[2].who == [DE] and again.beats[2].how == "lost"


def test_a_pick_fumbled_back_and_a_fumble_into_the_end_zone_are_drawn() -> None:
    picked = {"play_type": "pass", "play_type_nfl": "PASS", "passer_player_id": QB,
              "receiver_player_id": WR, "air_yards": 20.0, "interception": 1.0,
              "interception_player_id": CB, "return_yards": 10.0, "fumble": 1.0,
              "fumbled_1_player_id": CB, "forced_fumble_player_1_player_id": WR,
              "solo_tackle_1_player_id": WR, "solo_tackle_1_team": "LV"}  # fmt: skip
    back = of(**picked, fumble_lost=1.0, fumble_recovery_1_player_id=RB,
              fumble_recovery_1_team="LV")  # fmt: skip
    assert kinds(back) == ["throw", "interception", "tackle", "fumble"]
    assert back.beats[2].who == [WR]  # the offense's, on the return
    assert back.beats[3].who == [RB] and back.beats[3].how == "lost"
    # Out of the end zone ahead: a touchback, its spot the goal line.
    catch = {"play_type": "pass", "play_type_nfl": "PASS", "passer_player_id": QB,
             "receiver_player_id": WR, "complete_pass": 1.0, "air_yards": 5.0,
             "yards_gained": 9.0, "yardline_100": 10.0, "fumble": 1.0,
             "fumbled_1_player_id": WR, "forced_fumble_player_1_player_id": CB}  # fmt: skip
    out = of(**catch, fumble_out_of_bounds=1.0, fumble_lost=1.0, touchback=1.0)
    assert kinds(out) == ["throw", "catch", "outOfBounds", "fumble"]
    assert out.beats[3].how == "outOfBounds" and out.beats[3].at and out.beats[3].at.x == 10.0
    # Fallen on in it by his own side: a touchdown.
    scored = of(**catch | {"yards_gained": 10.0}, touchdown=1.0, fumble_recovery_1_player_id=RB)
    assert kinds(scored) == ["throw", "catch", "tackle", "fumble"]
    assert scored.beats[3].who == [RB] and scored.beats[3].at and scored.beats[3].at.x == 10.0


def test_kicks_fumbles_and_laterals_wait_for_later() -> None:
    back = row(play_type="kickoff", play_type_nfl="KICK_OFF", kick_distance=50.0,
               own_kickoff_recovery=1.0)  # fmt: skip
    assert partial(back, ROSTER) == Skip("kick recovered")
    free = row(play_type="kickoff", play_type_nfl="FREE_KICK", kick_distance=50.0)
    assert partial(free, ROSTER) == Skip("free kick")
    assert partial(row(play_type="punt", play_type_nfl="PUNT", punt_blocked=1.0), ROSTER) == Skip(
        "blocked kick"
    )
    blocked = row(play_type="field_goal", play_type_nfl="FIELD_GOAL", field_goal_result="blocked")
    assert partial(blocked, ROSTER) == Skip("blocked kick")
    scored = row(play_type="punt", play_type_nfl="PUNT", punt_blocked=1.0,
                 blocked_player_id=DE, touchdown=1.0)  # fmt: skip
    assert partial(scored, ROSTER) == Skip("blocked kick")
    never = row(play_type="extra_point", play_type_nfl="XP_KICK", extra_point_result=None)
    assert partial(never, ROSTER) == Skip("aborted kick")
    # Kicked, then wiped by a foul: the record has no result; wide where it says, else good.
    flagged = of(**never | {"penalty": 1.0, "penalty_type": "Defensive Offside"})
    # Wiped by a foul, the record gives it no result: none (the try is kicked again).
    assert kinds(flagged)[0] == "attempt" and flagged.beats[0].result is None
    wide = of(**never | {"penalty": 1.0, "fb_wide_left": 1})
    assert wide.beats[0].result == "wide" and wide.beats[0].at and wide.beats[0].at.lane == "left"
    assert partial(row(fumble=1.0), ROSTER) == Skip("fumble")
    assert partial(row(lateral_rusher_player_id=WR), ROSTER) == Skip("lateral")


def test_one_lateral_is_pitched_where_the_first_man_s_yards_end() -> None:
    # On a run: the back's yards, then the lateral man's to the play's.
    ran = of(rusher_player_id=RB, rushing_yards=4.0, lateral_rusher_player_id=WR,
             lateral_rushing_yards=8.0, yards_gained=12.0, solo_tackle_1_player_id=LB)  # fmt: skip
    assert kinds(ran) == ["handoff", "lateral", "tackle"]
    assert ran.beats[1].who == [WR] and ran.beats[1].at and ran.beats[1].at.x == 4.0
    # After a catch: the air yards and the yards after it.
    pass_ = {"play_type": "pass", "play_type_nfl": "PASS", "passer_player_id": QB,
             "receiver_player_id": WR, "complete_pass": 1.0, "air_yards": 6.0,
             "yards_after_catch": 3.0}  # fmt: skip
    caught = of(**pass_, lateral_receiver_player_id=RB, lateral_receiving_yards=5.0,
                yards_gained=14.0, out_of_bounds=1.0)  # fmt: skip
    assert kinds(caught)[:3] == ["throw", "catch", "lateral"]
    assert caught.beats[2].who == [RB] and caught.beats[2].at and caught.beats[2].at.x == 9.0
    # Yards that don't add up (more than one lateral): a chain, the catch's run cut where he
    # pitched it, then the lateral, then a tackle (best story); back to the passer: not drawn.
    more = of(**pass_, lateral_receiver_player_id=RB, lateral_receiving_yards=5.0,
              yards_gained=20.0, receiving_yards=9.0)  # fmt: skip
    assert kinds(more) == ["throw", "catch", "tackle"] and more.beats[2].who == []
    assert [(b.kind, b.who) for b in more.chain] == [("lateral", [RB]), ("tackle", [])]
    back = row(**pass_, lateral_receiver_player_id=QB, lateral_receiving_yards=5.0,
               yards_gained=14.0)  # fmt: skip
    assert partial(back, ROSTER) == Skip("lateral")
    # The lateral's man may fumble at its end; nobody before him.
    lost = of(**pass_, lateral_receiver_player_id=RB, lateral_receiving_yards=5.0,
              yards_gained=14.0, fumble=1.0, fumble_lost=1.0, fumbled_1_player_id=RB,
              fumble_recovery_1_player_id=CB, solo_tackle_1_player_id=LB)  # fmt: skip
    assert kinds(lost) == ["throw", "catch", "lateral", "tackle", "fumble"]
    assert lost.beats[4].who == [CB] and lost.beats[4].how == "lost"
    first = row(**pass_, lateral_receiver_player_id=RB, lateral_receiving_yards=5.0,
                yards_gained=14.0, fumble=1.0, fumbled_1_player_id=WR,
                fumble_recovery_1_player_id=WR)  # fmt: skip
    # The catch's man first: a chain (he stumbles, falls on it, then pitches it).
    chained = partial(first, ROSTER)
    assert isinstance(chained, PartialDown)
    assert [b.kind for b in chained.chain] == ["fumble", "lateral", "tackle"]
    picked = of(**pass_ | {"complete_pass": 0.0}, interception=1.0, interception_player_id=CB,
                lateral_interception_player_id=LB, yards_gained=0.0)  # fmt: skip
    assert kinds(picked) == ["throw", "interception", "tackle"]
    assert [(b.kind, b.who) for b in picked.chain] == [("lateral", [LB]), ("tackle", [])]


def test_a_fumbled_snap_is_off_the_quarterback_s_hands_then_fallen_on() -> None:
    # The record calls it an aborted run, and often a lateral recovery.
    snap = {"aborted_play": 1.0, "fumble": 1.0, "rusher_player_id": QB, "yards_gained": 0.0,
            "fumbled_1_player_id": QB, "lateral_recovery": 1.0}  # fmt: skip
    kept = of(**snap, fumble_recovery_1_player_id=QB)
    assert kinds(kept) == ["muff", "fumble"] and kept.beats[0].who == [QB]
    assert kept.beats[1].who == [QB] and not kept.beats[1].how and kept.dropback is False
    lost = of(**snap, fumble_lost=1.0, fumble_recovery_1_player_id=DE)
    assert kinds(lost) == ["muff", "fumble"] and lost.beats[1].how == "lost"
    # Picked up by the back, the record's runner, who ran on with it: the run's end after.
    on = of(**snap | {"rusher_player_id": RB, "yards_gained": 6.0},
            fumble_recovery_1_player_id=RB, solo_tackle_1_player_id=LB)  # fmt: skip
    assert kinds(on) == ["muff", "fumble", "tackle"] and on.beats[0].who == [QB]
    assert on.beats[1].who == [RB] and on.beats[2].who == [LB]
    assert on.beats[2].at and on.beats[2].at.x == 6.0
    # Run back by the defense: the yards back from where he picked it up (complete.py).
    back = of(**snap, fumble_lost=1.0, fumble_recovery_1_player_id=LB,
              fumble_recovery_1_team="CHI", fumble_recovery_1_yards=20.0)  # fmt: skip
    assert kinds(back) == ["muff", "fumble", "tackle"] and back.beats[1].how == "lost"
    assert back.beats[2].at and back.beats[2].at.x == -20.0
    # Out of the back of his end zone: a safety, its spot his goal line.
    safety = of(**snap, fumble_out_of_bounds=1.0, safety=1.0, yardline_100=98.0)
    assert kinds(safety) == ["muff", "fumble"] and safety.beats[1].how == "outOfBounds"
    assert safety.beats[1].at and safety.beats[1].at.x == -2.0
    # A handoff gone wrong waits.
    handed = row(**snap | {"rusher_player_id": RB}, fumble_recovery_1_player_id=WR)
    assert isinstance(partial(handed, ROSTER), Skip)


def test_a_fumble_fallen_on_by_either_side_or_run_back_is_drawn() -> None:
    run = {"rusher_player_id": RB, "yards_gained": 4.0, "fumble": 1.0, "fumbled_1_player_id": RB,
           "forced_fumble_player_1_player_id": LB, "solo_tackle_1_player_id": CB}  # fmt: skip
    p = of(**run, fumble_recovery_1_player_id=WR, fumble_recovery_1_yards=1.0)
    assert kinds(p) == ["handoff", "tackle", "fumble"]
    assert p.beats[1].who == [LB, CB]  # who forced it first, then the tackle
    assert p.beats[2].who == [WR] and p.beats[2].how is None
    out = of(**run, fumble_out_of_bounds=1.0)
    assert kinds(out) == ["handoff", "outOfBounds", "fumble"]
    assert out.beats[2].how == "outOfBounds" and out.beats[2].who == []
    lost = of(**run, fumble_lost=1.0, fumble_recovery_1_player_id=CB)
    assert kinds(lost) == ["handoff", "tackle", "fumble"]
    assert lost.beats[2].who == [CB] and lost.beats[2].how == "lost"
    # Run back: from the hit the other way, to a tackle by the offense, or a touchdown.
    back = {**run, "fumble_lost": 1.0, "fumble_recovery_1_player_id": LB,
            "fumble_recovery_1_yards": 12.0, "fumble_recovery_1_team": "CHI",
            "solo_tackle_1_team": "CHI"}  # fmt: skip
    returned = of(**back, assist_tackle_1_player_id=WR, assist_tackle_1_team="LV")
    assert kinds(returned) == ["handoff", "tackle", "fumble", "tackle"]
    assert returned.beats[1].who == [LB, CB]  # the return's tackler is not the hit's
    assert returned.beats[2].who == [LB] and returned.beats[2].how == "lost"
    end = returned.beats[3]
    assert end.who == [WR] and end.at and end.at.x == 4.0 - 12.0
    scored = of(**back, return_touchdown=1.0, yardline_100=60.0)
    assert kinds(scored) == ["handoff", "tackle", "fumble", "touchdown"]
    assert scored.beats[3].at and scored.beats[3].at.x == -40.0
    # A sacked passer's, rolling out of bounds: the sack, then the fumble going out.
    sacked = of(play_type="pass", play_type_nfl="SACK", sack=1.0, sack_player_id=DE,
                passer_player_id=QB, yards_gained=-7.0, fumble=1.0, fumbled_1_player_id=QB,
                fumble_out_of_bounds=1.0)  # fmt: skip
    assert kinds(sacked) == ["sack", "fumble"] and sacked.beats[1].how == "outOfBounds"
    # Run on by the offense, picked up and moved: a chain, the hit, then he runs it on;
    # fumbled by someone else: later.
    moved = of(**run, fumble_recovery_1_player_id=WR, fumble_recovery_1_yards=8.0)
    assert [b.kind for b in moved.chain] == ["fumble", "tackle"] and moved.chain[0].who == [WR]
    other = row(**run | {"fumbled_1_player_id": QB}, fumble_recovery_1_player_id=RB)
    assert partial(other, ROSTER) == Skip("fumble")


def test_a_two_point_try_good_ends_in_the_end_zone_and_no_good_short_of_it() -> None:
    def tried(result: str, **over: Any) -> PartialDown:
        return of(play_type_nfl="PAT2", down=None, ydstogo=None, yardline_100=2.0,
                  two_point_conv_result=result, two_point_attempt=1.0, **over)  # fmt: skip

    passed = {"play_type": "pass", "passer_player_id": QB, "receiver_player_id": WR}
    good = tried("success", air_yards=2.0, yards_gained=2.0, **passed)
    assert good.two_point and kinds(good) == ["throw", "catch", "touchdown"]
    assert good.down is None and good.yardline == 98
    assert kinds(tried("failure", air_yards=3.0, **passed)) == ["throw", "incomplete"]
    run = {"rusher_player_id": RB}
    assert kinds(tried("success", yards_gained=2.0, **run)) == ["handoff", "touchdown"]
    stopped = tried("failure", yards_gained=1.0, **run)
    assert kinds(stopped) == ["handoff", "tackle"]


def test_rows_that_are_not_downs_are_none() -> None:
    assert partial(row(play_type=None, play_type_nfl="END_QUARTER"), ROSTER) is None
    assert partial(row(play_type="no_play", play_type_nfl="TIMEOUT", timeout=1.0), ROSTER) is None


def test_participation_and_ftn_give_the_look_the_hash_and_all_22() -> None:
    offense = ";".join([QB, RB, WR] + [f"00-00001{n:02d}" for n in range(8)])
    defense = ";".join([LB, CB, DE] + [f"00-00002{n:02d}" for n in range(8)])
    p = of(rusher_player_id=RB, yards_gained=2.0, solo_tackle_1_player_id=LB,
           part_offense_players=offense, part_defense_players=defense,
           part_offense_positions="QB;RB;WR;" + ";".join(["T", "G"] * 4),
           part_defense_positions="ILB;CB;DE;" + ";".join(["DT", "SS"] * 4),
           part_offense_formation="SHOTGUN", part_defense_coverage_type="COVER_3",
           part_defense_man_zone_type="ZONE_COVERAGE", part_defenders_in_box=7,
           ftn_starting_hash="L", ftn_qb_location="S", ftn_n_blitzers=1, ftn_rpo=True,
           ftn_motion=False)  # fmt: skip
    assert len(p.players) == 22
    lb = next(x for x in p.players if x.person == LB)
    assert (lb.unit, lb.pos, lb.weight) == ("defense", "ILB", 240)  # charted position wins
    assert p.hash == -HASH and p.concept == "rpo"
    look = p.look
    assert (look.formation, look.coverage, look.man, look.box, look.blitzers) == (
        "shotgun",
        "cover 3",
        False,
        7,
        1,
    )
    assert look.motion is False


def test_a_man_participation_lists_twice_is_on_the_field_once() -> None:
    defense = ";".join([LB, LB, CB] + [f"00-00002{n:02d}" for n in range(8)])
    p = of(rusher_player_id=RB, yards_gained=2.0, part_defense_players=defense,
           part_defense_positions="ILB;ILB;CB;" + ";".join(["DT", "SS"] * 4))  # fmt: skip
    assert [x.person for x in p.players].count(LB) == 1
    assert len(p.players) == 10


def test_ftn_says_when_a_ball_was_contested_and_when_the_receiver_made_the_catch() -> None:
    def catch(**ftn: object):
        return of(play_type="pass", play_type_nfl="PASS", passer_player_id=QB,
                  receiver_player_id=WR, complete_pass=1.0, air_yards=8.0, yards_gained=8.0,
                  **ftn)  # fmt: skip

    p = catch(ftn_contested_ball=True, ftn_created_reception=False)
    assert (p.contested, p.created) == (True, False)
    p = catch(ftn_contested_ball=False, ftn_created_reception=True)
    assert (p.contested, p.created) == (False, True)
    assert catch().created is None  # not charted


def test_before_participation_the_roster_says_whose_unit_each_named_player_is() -> None:
    p = of(rusher_player_id=RB, yards_gained=1.0, solo_tackle_1_player_id=LB,
           assist_tackle_1_player_id="00-0000099")  # fmt: skip
    units = {x.person: (x.unit, x.pos) for x in p.players}
    assert units == {RB: ("offense", "RB"), LB: ("defense", "LB"), "00-0000099": ("defense", None)}
    assert p.look.formation is None and p.look.no_huddle is False


def test_2016_to_2022_participation_has_ids_and_groups_but_no_positions() -> None:
    offense = ";".join([QB, RB, WR] + [f"00-00001{n:02d}" for n in range(8)])
    p = of(rusher_player_id=RB, yards_gained=2.0, part_offense_players=offense,
           part_offense_personnel="1 RB, 1 TE, 3 WR", part_defense_personnel="4 DL, 2 LB, 5 DB",
           part_offense_formation="I_FORM", shotgun=0.0)  # fmt: skip
    assert len(p.players) == 11
    by = {x.person: x.pos for x in p.players}
    assert by[RB] == "RB" and by["00-0000100"] is None  # the roster's word, when it has one
    look = p.look
    # The set (I_FORM) is 2016-22 only, which the newest source lacks: not kept.
    assert (look.formation, look.offense_personnel, look.linemen) == ("under center", "11", 5)
    assert "set" not in type(look).model_fields
    assert look.defense_personnel == "4-2-5"


def test_a_kick_at_the_posts_keeps_the_kicker_and_how_it_went() -> None:
    def kicked(result: str, **flags: Any) -> PartialDown:
        return of(play_type="field_goal", play_type_nfl="FIELD_GOAL", down=4.0,
                  yardline_100=27.0, field_goal_result=result, kicker_player_id=WR,
                  **flags)  # fmt: skip

    good = kicked("made")
    assert good.concept == "field goal" and kinds(good) == ["attempt"]
    attempt = good.beats[0]
    assert attempt.who == [WR] and attempt.result == "good" and good.yardline == 73
    wide = kicked("missed", fb_wide_left=1).beats[0]
    assert wide.result == "wide" and wide.at and wide.at.lane == "left"
    post = kicked("missed", fb_right_upright=1).beats[0]
    assert post.result == "upright" and post.at and post.at.lane == "right"
    assert kicked("missed", fb_short=1).beats[0].result == "short"
    assert kicked("missed", fb_crossbar=1).beats[0].result == "crossbar"
    unsaid = kicked("missed").beats[0]  # no side in the record: completion picks one
    assert unsaid.result == "wide" and unsaid.at and unsaid.at.lane is None
    xp = of(play_type="extra_point", play_type_nfl="XP_KICK", down=None, ydstogo=None,
            yardline_100=15.0, extra_point_result="failed", fb_wide_right=1)  # fmt: skip
    assert xp.concept == "extra point" and xp.beats[0].result == "wide"


def test_a_punt_nobody_returned_keeps_where_it_ended_and_how() -> None:
    def punted(**over: Any) -> PartialDown:
        return of(play_type="punt", play_type_nfl="PUNT", down=4.0, yardline_100=60.0,
                  kick_distance=44.0, punter_player_id=QB, **over)  # fmt: skip

    fair = punted(punt_fair_catch=1.0, punt_returner_player_id=CB)
    assert fair.concept == "punt" and kinds(fair) == ["punt", "fairCatch"]
    assert fair.beats[0].who == [QB] and fair.beats[0].at and fair.beats[0].at.x == 44
    assert fair.beats[1].who == [CB]
    for flag, how in (("punt_downed", "downed"), ("punt_out_of_bounds", "outOfBounds"),
                      ("touchback", "touchback")):  # fmt: skip
        p = punted(**{flag: 1.0})
        assert kinds(p) == ["punt", "dead"] and p.beats[1].how == how


def test_a_returned_punt_is_fielded_and_run_back() -> None:
    def punted(**over: Any) -> PartialDown:
        return of(play_type="punt", play_type_nfl="PUNT", down=4.0, yardline_100=60.0,
                  kick_distance=44.0, punter_player_id=QB, punt_returner_player_id=CB,
                  **over)  # fmt: skip

    p = punted(return_yards=8.0, solo_tackle_1_player_id=LB)
    assert kinds(p) == ["punt", "fielded", "tackle"]
    assert p.beats[1].who == [CB] and p.beats[2].who == [LB]
    assert p.beats[2].at and p.beats[2].at.x == 36
    out = punted(return_yards=12.0, out_of_bounds=1.0)
    assert (
        kinds(out) == ["punt", "fielded", "outOfBounds"]
        and out.beats[2].at
        and out.beats[2].at.x == 32
    )
    score = punted(return_yards=84.0, touchdown=1.0)
    assert (
        kinds(score) == ["punt", "fielded", "touchdown"]
        and score.beats[2].at
        and score.beats[2].at.x == -40
    )
    # Hit on the return and stripped: the tackle, then the fumble, as on a run; the kicking
    # team (LV, the record's posteam on a punt) hits, and falls on it, lost.
    loose = {"return_yards": 6.0, "fumble": 1.0, "fumbled_1_player_id": CB,
             "forced_fumble_player_1_player_id": LB, "solo_tackle_1_player_id": WR,
             "solo_tackle_1_team": "LV"}  # fmt: skip
    kept = punted(**loose, fumble_recovery_1_player_id=CB)
    assert kinds(kept) == ["punt", "fielded", "tackle", "fumble"]
    assert kept.beats[2].who == [LB, WR] and kept.beats[3].who == [CB] and not kept.beats[3].how
    lost = punted(**loose, fumble_lost=1.0, fumble_recovery_1_player_id=WR)
    assert lost.beats[3].who == [WR] and lost.beats[3].how == "lost"
    # Muffed (nobody forced it, nobody ran with it): off his hands, then fallen on.
    muff = {"return_yards": 0.0, "fumble": 1.0, "fumbled_1_player_id": CB}
    mine = punted(**muff, fumble_recovery_1_player_id=CB)
    assert kinds(mine) == ["punt", "muff", "fumble"]
    assert mine.beats[1].who == [CB] and mine.beats[2].who == [CB] and not mine.beats[2].how
    theirs = punted(**muff, fumble_lost=1.0, fumble_recovery_1_player_id=WR)
    assert kinds(theirs) == ["punt", "muff", "fumble"] and theirs.beats[2].how == "lost"
    out = punted(**muff, fumble_out_of_bounds=1.0)
    assert kinds(out) == ["punt", "muff", "fumble"] and out.beats[2].how == "outOfBounds"
    # One the record calls a muff, picked up by him and run back: the return's end follows,
    # back from where it came down. Not called a muff, or lost, it waits.
    held = of(play_type="punt", play_type_nfl="PUNT", **muff, punt_returner_player_id=CB,
              fumble_recovery_1_player_id=CB, solo_tackle_1_player_id=WR)  # fmt: skip
    # (a chain: he stumbled, fell on it himself, and was tackled)
    assert kinds(held)[-1] == "tackle" and held.beats[-1].who == []
    assert held.chain[0].kind == "fumble" and held.chain[0].who == [CB]
    ran = punted(**(muff | {"return_yards": 7.0}), fb_muff=1, fumble_recovery_1_player_id=CB,
                 solo_tackle_1_player_id=WR)  # fmt: skip
    assert kinds(ran) == ["punt", "muff", "fumble", "tackle"]
    tackle = ran.beats[3]
    assert ran.beats[2].who == [CB] and not ran.beats[2].how and tackle.who == [WR]
    assert tackle.at and tackle.at.x == 44 - 7  # the punt came down 44 yd out
    gone = row(play_type="punt", play_type_nfl="PUNT", **muff, punt_returner_player_id=CB,
               fb_muff=1, fumble_lost=1.0, fumble_recovery_1_player_id=WR,
               solo_tackle_1_player_id=WR)  # fmt: skip
    assert partial(gone, ROSTER) == Skip("fumble lost")
    # The kicking team falls on it and is touched down where he lies: the muff fallen on,
    # lost; in the end zone, a touchdown (its spot the goal line).
    touched = punted(**muff, fb_muff=1, fumble_lost=1.0, fumble_recovery_1_player_id=WR,
                     fumble_recovery_1_team="LV", solo_tackle_1_player_id=CB)  # fmt: skip
    assert kinds(touched) == ["punt", "muff", "fumble"] and touched.beats[2].how == "lost"
    kept = punted(**muff, fb_muff=1, fumble_recovery_1_player_id=RB,
                  fumble_recovery_1_team="CHI", solo_tackle_1_player_id=WR)  # fmt: skip
    assert kinds(kept) == ["punt", "muff", "fumble"] and kept.beats[2].who == [RB]
    assert not kept.beats[2].how
    scored = row(play_type="punt", play_type_nfl="PUNT", **muff, punt_returner_player_id=CB,
                 fb_muff=1, fumble_lost=1.0, fumble_recovery_1_player_id=WR,
                 fumble_recovery_1_team="LV", touchdown=1.0)  # fmt: skip
    in_it = partial(scored, ROSTER)
    assert isinstance(in_it, PartialDown) and kinds(in_it) == ["punt", "muff", "fumble"]
    assert in_it.beats[2].how == "lost" and in_it.beats[2].at and in_it.beats[2].at.x == 65.0


def test_a_kickoff_is_drawn_from_the_kicking_side() -> None:
    def kicked(**over: Any) -> PartialDown:
        # The record's posteam (LV) receives; CHI kicks from its 35.
        base = {"play_type": "kickoff", "play_type_nfl": "KICK_OFF", "down": None,
                "ydstogo": None, "yardline_100": 35.0, "kick_distance": 65.0,
                "kicker_player_id": LB, "kickoff_returner_player_id": RB}  # fmt: skip
        return of(**(base | over))

    tb = kicked(touchback=1.0)
    assert tb.concept == "kickoff" and tb.yardline == 35
    assert kinds(tb) == ["kickoff", "dead"] and tb.beats[1].how == "touchback"
    assert tb.beats[0].who == [LB] and tb.beats[0].at and tb.beats[0].at.x == 65
    units = {x.person: x.unit for x in tb.players}
    assert units[LB] == "offense" and units[RB] == "defense"  # the kicker's side is the call's
    assert kinds(kicked(kickoff_fair_catch=1.0, kick_distance=60.0)) == ["kickoff", "fairCatch"]
    out = kicked(kickoff_out_of_bounds=1.0, kick_distance=25.0)  # the record keeps the 40
    assert kinds(out) == ["kickoff", "dead"] and out.beats[0].at and out.beats[0].at.x is None
    back = kicked(return_yards=24.0, solo_tackle_1_player_id=WR)
    assert kinds(back) == ["kickoff", "fielded", "tackle"] and back.beats[1].who == [RB]
    assert back.beats[2].at and back.beats[2].at.x == 41
    score = kicked(return_yards=100.0, touchdown=1.0)
    assert score.beats[2].kind == "touchdown" and score.beats[2].at and score.beats[2].at.x == -35
    # Short and nobody runs it back: onside, loose off the tee, to the receivers (`lost`) or
    # the kicking team (who the record names); fair caught, it is any fair catch.
    onside = kicked(kick_distance=11.0)
    assert kinds(onside) == ["kickoff", "fumble"] and onside.beats[1].how == "lost"
    assert onside.beats[0].at and onside.beats[0].at.x == 11 and onside.beats[1].who == []
    ours = kicked(kick_distance=12.0, own_kickoff_recovery=1.0,
                  own_kickoff_recovery_player_id=WR)  # fmt: skip
    assert kinds(ours) == ["kickoff", "fumble"] and ours.beats[1].who == [WR]
    assert not ours.beats[1].how
    pooch = kicked(kick_distance=18.0, kickoff_fair_catch=1.0)
    assert kinds(pooch) == ["kickoff", "fairCatch"]


def test_a_chain_is_told_from_the_fields_outcome_first() -> None:
    from fb.nfl.evidence import following

    # Sacked and stripped, his back falls on it and is hit; it comes out again and the
    # defense runs it in: the sack, then the chain.
    sack = row(play_type="pass", play_type_nfl="SACK", sack=1.0, sack_player_id=DE,
               passer_player_id=QB, yards_gained=-1.0, fumble=1.0, fumble_lost=1.0,
               fumbled_1_player_id=QB, fumbled_1_team="LV",
               forced_fumble_player_1_player_id=DE, forced_fumble_player_1_team="CHI",
               fumble_recovery_1_player_id=RB, fumble_recovery_1_team="LV",
               fumble_recovery_1_yards=0.0, fumbled_2_player_id=RB, fumbled_2_team="LV",
               forced_fumble_player_2_player_id=LB, forced_fumble_player_2_team="CHI",
               fumble_recovery_2_player_id=CB, fumble_recovery_2_team="CHI",
               touchdown=1.0, return_touchdown=1.0, td_team="CHI", td_player_id=CB)  # fmt: skip
    chained = of(**sack)
    assert kinds(chained) == ["sack"] and chained.beats[0].at and chained.beats[0].at.x == -6.0
    assert [(b.kind, b.who) for b in chained.chain] == [
        ("fumble", [RB]), ("tackle", [LB]), ("fumble", [CB]), ("touchdown", [])
    ]  # fmt: skip
    assert chained.chain[2].how == "lost"
    # A catch pitched to another, who is tackled where the next down starts; a man with it
    # hit by nobody stumbled (a tackle by nobody before the fumble).
    pass_ = row(play_type="pass", play_type_nfl="PASS", passer_player_id=QB,
                receiver_player_id=WR, complete_pass=1.0, air_yards=6.0, receiving_yards=9.0,
                yards_gained=30.0, lateral_receiver_player_id=RB, lateral_receiving_yards=1.0,
                fumble=1.0, fumbled_1_player_id=RB, fumble_recovery_1_player_id=RB,
                solo_tackle_1_player_id=LB, solo_tackle_1_team="CHI", qtr=4.0)  # fmt: skip
    nxt = row(yardline_100=50.0, qtr=4.0, play_id=102.0)
    assert following([pass_, nxt]) == [nxt, None]
    told = partial(pass_, ROSTER, nxt)
    assert isinstance(told, PartialDown) and told.beats[2].who == []  # where he pitched it
    assert [(b.kind, b.who) for b in told.chain] == [
        ("lateral", [RB]), ("tackle", []), ("fumble", [RB]), ("tackle", [LB])
    ]  # fmt: skip
    end = told.chain[-1].at
    assert end and end.x == 15.0  # from the 35 to the 50


def test_a_long_snap_bobbled_then_punted_and_a_bad_snap_to_the_punter() -> None:
    punt = row(play_type="punt", play_type_nfl="PUNT", punter_player_id=RB,
               punt_returner_player_id=CB, kick_distance=45.0, punt_fair_catch=1.0, fumble=1.0,
               fumbled_1_player_id=RB, fumble_recovery_1_player_id=RB,
               fumble_recovery_1_team="LV")  # fmt: skip
    roster = ROSTER | {RB: ROSTER[RB].model_copy(update={"position": "P"})}
    bobbled = partial(punt, roster)
    assert isinstance(bobbled, PartialDown)
    assert kinds(bobbled) == ["bobble", "punt", "fairCatch"] and bobbled.beats[0].who == [RB]
    # In punt formation the snap goes to the punter: his to fumble, or fall on.
    aborted = row(aborted_play=1.0, fumble=1.0, rusher_player_id=RB, yards_gained=7.0,
                  fumbled_1_player_id=RB, fumble_recovery_1_player_id=RB,
                  solo_tackle_1_player_id=LB)  # fmt: skip
    ran = partial(aborted, roster)
    assert isinstance(ran, PartialDown) and ran.snapped == RB
    assert kinds(ran) == ["bobble", "tackle"]
