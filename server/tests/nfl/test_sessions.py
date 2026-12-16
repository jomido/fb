"""Sessions in fake time: position from real time alone, moments sent as they fall due."""

import asyncio
from itertools import pairwise

import pytest

from fb.messages import (
    ClockEvent,
    DowntimeEvent,
    PlayEvent,
    ServerMessage,
    SessionEnded,
    SnapEvent,
)
from fb.nfl import sessions
from fb.nfl.build import SNAP_LEAD
from fb.nfl.timeline import SnapMoment
from tests.nfl.fixtures import timeline

TIMELINE = timeline(undrawn=True)  # with downs not drawn, as an older build may have


def new(speed: float = 1.0, origin: float = 0.0, now: float = 0.0, trim: bool = False):
    return sessions.new_session("s1", 1, TIMELINE, speed, trim, origin, now)


class FakeTime:
    def __init__(self, now: float = 0.0) -> None:
        self.now = now
        self.log: list[tuple[float, ServerMessage]] = []
        self.on_sleep = lambda: None

    def clock(self) -> float:
        return self.now

    async def sleep(self, seconds: float) -> None:
        self.now += seconds
        self.on_sleep()
        await asyncio.sleep(0)

    async def send(self, _: sessions.LiveSession, m: ServerMessage) -> None:
        self.log.append((round(self.now, 3), m))


def plays(log: list[tuple[float, ServerMessage]]) -> list[tuple[float, int]]:
    return [(at, m.play.seq) for at, m in log if isinstance(m, PlayEvent)]


def test_a_new_session_holds_only_what_is_due() -> None:
    s = new()
    assert [p.seq for p in sessions.joined(s, 0.0).plays] == [0]  # the game start, at 0
    assert sessions.joined(s, 0.0).clock is not None


def test_moments_go_out_on_time_then_the_session_ends() -> None:
    t = FakeTime()
    s = new(speed=64)
    asyncio.run(sessions.run(s, t.clock, t.sleep, t.send))
    sent = plays(t.log)
    assert [seq for _, seq in sent] == list(range(1, len(TIMELINE.plays)))
    assert sent[:2] == [(round(6 / 64, 3), 1), (round(45 / 64, 3), 2)]
    assert isinstance(t.log[-1][1], SessionEnded) and s.ended
    kinds = {type(m) for _, m in t.log}
    assert {ClockEvent, DowntimeEvent, PlayEvent, SnapEvent, SessionEnded} == kinds


def test_a_down_goes_out_before_its_snap_and_its_play_at_the_whistle() -> None:
    t = FakeTime()
    asyncio.run(sessions.run(new(), t.clock, t.sleep, t.send))
    snap = next(m for _, m in t.log if isinstance(m, SnapEvent) and m.down.seq == 2)
    order = [m for _, m in t.log if isinstance(m, (SnapEvent, PlayEvent))]
    at = order.index(snap)
    landed = order[at + 1]
    assert isinstance(landed, PlayEvent) and landed.play.seq == 2
    assert snap.down.lead == pytest.approx(SNAP_LEAD)  # the run is snapped at 40 s
    assert snap.down.call is not None and snap.down.call.id == "2"
    assert snap.down.offense == "away" and snap.down.qtr == 1


def test_a_join_gets_the_latest_down_under_way_or_over() -> None:
    before, during = sessions.joined(new(now=39.0), 39.0), sessions.joined(new(now=41.0), 41.0)
    assert before.down is not None and before.down.seq == 1  # the kickoff, not drawn
    assert before.down.call is None and before.down.live > 0
    assert before.drawn is None  # no down drawn yet
    assert during.drawn is None  # the latest is drawn itself
    assert during.down is not None and during.down.seq == 2
    assert during.down.lead == pytest.approx(-1.0)  # snapped a second ago
    after = sessions.joined(new(now=50.0), 50.0).down  # the run has landed: its end held
    assert after is not None and after.seq == 2 and after.lead == pytest.approx(-10.0)


def test_under_trim_the_lead_is_to_the_snap_in_session_time() -> None:
    s = new(trim=True)
    for i, m in enumerate(TIMELINE.moments):
        if isinstance(m, SnapMoment):
            assert 0 <= s.snaps[i] - s.ats[i] <= SNAP_LEAD + 1e-9


def test_joined_reads_the_clock_and_any_break_now() -> None:
    # A join gets what has been sent (new_session catches up silently), and
    # the clock as it reads now.
    s = new(now=60.0)
    early = sessions.joined(s, 60.0)  # the clock started at 40, from 15:00
    assert [p.seq for p in early.plays] == [0, 1, 2]
    assert early.clock is not None
    assert (early.clock.clock, early.clock.running) == (880.0, True)
    assert early.downtime is None

    s = new(now=300.0)
    mid = sessions.joined(s, 300.0)  # the home timeout, 256-330
    assert mid.downtime is not None
    assert (mid.downtime.key, mid.downtime.side) == ("timeout", "home")
    assert mid.clock is not None and (mid.clock.clock, mid.clock.running) == (840.0, False)
    assert mid.plays[-1].kind == "timeout"


def test_a_session_whose_time_is_past_is_over() -> None:
    s = new(origin=0.0, now=TIMELINE.end + 1)
    assert s.ended and s.emitted == len(TIMELINE.moments)
    assert len(sessions.joined(s, TIMELINE.end + 1).plays) == len(TIMELINE.plays)


def test_speed_changes_keep_the_position() -> None:
    s = new(speed=2.0)
    assert sessions.position_of(s, 30.0) == 60.0
    sessions.set_speed(s, 8.0, 30.0)
    assert sessions.position_of(s, 30.0) == 60.0
    assert sessions.position_of(s, 31.0) == 68.0
    assert sessions.ends_at(s) == s.origin + TIMELINE.end / 8.0


def test_speed_change_mid_run() -> None:
    t = FakeTime()
    s = new(speed=1.0)

    def speed_up() -> None:
        if t.now >= 20 and s.speed == 1.0:
            sessions.set_speed(s, 4.0, t.now)

    t.on_sleep = speed_up
    asyncio.run(sessions.run(s, t.clock, t.sleep, t.send))
    # Play 1 lands at game-second 6 (real 6). Play 2 at 45: 20 at 1x, then 25 more at 4x.
    assert plays(t.log)[:2] == [(6.0, 1), (26.25, 2)]


def test_shortened_down_time_lasts_at_most_its_kinds_max() -> None:
    from fb.nfl import pacing
    from fb.nfl.timeline import ClockMoment, DowntimeMoment

    s = new(trim=True)
    assert s.ats == sorted(s.ats)
    whole = sum(d.end - d.start for d in TIMELINE.downtime)
    kept = sum(min(d.end - d.start, pacing.DOWNTIME_MAX[d.key]) for d in TIMELINE.downtime)
    assert s.ats[-1] == pytest.approx(TIMELINE.end - whole + kept)
    began: dict[str, float] = {}
    for at, m in zip(s.ats, TIMELINE.moments, strict=True):
        if isinstance(m, DowntimeMoment) and m.started:
            began[m.key] = at
        elif isinstance(m, DowntimeMoment):
            assert at - began.pop(m.key) <= pacing.DOWNTIME_MAX[m.key] + 1e-9
    # Nothing is cut while the clock runs: every span lasts as built.
    clocks = [(at, m) for at, m in zip(s.ats, TIMELINE.moments, strict=True)
              if isinstance(m, ClockMoment)]  # fmt: skip
    for (a, m), (b, n) in pairwise(clocks):
        if m.running and not n.running:
            assert b - a == pytest.approx(n.at - m.at)


def test_eviction_drops_oldest_ended() -> None:
    live = sessions.Sessions()
    for i in range(sessions.KEEP + 3):
        s = sessions.new_session(f"s{i}", 1, TIMELINE, 1.0, False, 0.0, 0.0)
        s.ended = i < 5
        live.by_id[s.id] = s
    sessions.evict(live)
    assert len(live.by_id) == sessions.KEEP
    assert "s0" not in live.by_id and "s5" in live.by_id


def test_a_join_during_a_down_not_drawn_gets_the_last_one_drawn_too() -> None:
    snaps = [m for m in TIMELINE.moments if isinstance(m, SnapMoment)]
    k = next(k for k, m in enumerate(snaps) if m.call is None and k > 0 and snaps[k - 1].call)
    marked, last = snaps[k], snaps[k - 1]
    joined = sessions.joined(new(now=marked.snap + 0.5), marked.snap + 0.5)
    assert joined.down is not None and joined.down.call is None
    assert joined.down.seq == TIMELINE.plays[marked.play].seq
    assert joined.drawn is not None and joined.drawn.call is not None
    assert joined.drawn.seq == TIMELINE.plays[last.play].seq


def test_at_speed_shortened_down_time_keeps_its_real_seconds() -> None:
    from fb.nfl import pacing
    from fb.nfl.timeline import DowntimeMoment

    s = new(speed=4.0, trim=True)
    began: dict[str, float] = {}
    longest = 0.0
    for at, m in zip(s.ats, TIMELINE.moments, strict=True):
        if isinstance(m, DowntimeMoment) and m.started:
            began[m.key] = at
        elif isinstance(m, DowntimeMoment):
            real = (at - began.pop(m.key)) / s.speed
            assert real <= pacing.DOWNTIME_MAX[m.key] + 1e-9
            longest = max(longest, real)
    assert longest == pytest.approx(10.0)  # halftime, cut to its max in real seconds


def test_a_speed_change_in_down_time_keeps_the_game_where_it_was() -> None:
    from fb.nfl.timeline import DowntimeMoment

    s = new(trim=True)
    # Into halftime: past its start, inside what is kept of it.
    i = next(
        i for i, m in enumerate(TIMELINE.moments)
        if isinstance(m, DowntimeMoment) and m.key == "halftime" and m.started
    )  # fmt: skip
    now = s.ats[i] + 4.0
    s.emitted = pacing_due(s, now)
    game = sessions.game_clock(TIMELINE, True, 1.0)(sessions.position_of(s, now))
    sessions.set_speed(s, 4.0, now)
    assert sessions.game_clock(TIMELINE, True, 4.0)(sessions.position_of(s, now)) == pytest.approx(
        game
    )
    # Halftime now keeps 40 game seconds (10 real), 4 of them gone: 9 real seconds more.
    # (A period that changes speed part way runs over its max: 4 + 9 here.)
    end = next(
        j for j, m in enumerate(TIMELINE.moments)
        if j > i and isinstance(m, DowntimeMoment) and m.key == "halftime"
    )  # fmt: skip
    assert (s.ats[end] - sessions.position_of(s, now)) / s.speed == pytest.approx(9.0)
    assert pacing_due(s, now) == s.emitted  # nothing sent early, nothing again


def pacing_due(s: sessions.LiveSession, now: float) -> int:
    from fb.nfl import pacing

    return pacing.due(s.ats, s.emitted, sessions.position_of(s, now))


def test_a_kickoff_goes_out_from_the_kicking_side() -> None:
    s = new()
    kicks = [m for m in TIMELINE.moments if isinstance(m, SnapMoment) and m.call is not None]
    kick = next(m for m in kicks if m.call is not None and m.call.concept == "kickoff")
    run = next(m for m in kicks if m.call is not None and m.call.concept != "kickoff")
    receiving = TIMELINE.plays[kick.play].possession
    assert sessions.down_of(s, kick, 0.0).offense not in (receiving, None)
    assert sessions.down_of(s, run, 0.0).offense == TIMELINE.plays[run.play].possession


def test_a_drawn_down_carries_its_drawn_whistle() -> None:
    from fb.nfl.complete import length

    s = new()
    snaps = [m for m in TIMELINE.moments if isinstance(m, SnapMoment)]
    drawn = next(m for m in snaps if m.call is not None)
    assert drawn.call is not None
    assert sessions.down_of(s, drawn, 0.0).whistle == length(drawn.call)
    blank = next((m for m in snaps if m.call is None), None)
    if blank is not None:
        assert sessions.down_of(s, blank, 0.0).whistle is None
