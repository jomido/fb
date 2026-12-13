"""Sessions in fake time: position from real time alone, moments sent as they fall due."""

import asyncio

from fb.messages import BreakEvent, ClockEvent, PlayEvent, ServerMessage, SessionEnded
from fb.nfl import sessions
from tests.nfl.fixtures import timeline

TIMELINE = timeline()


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
    assert {ClockEvent, BreakEvent, PlayEvent, SessionEnded} == kinds


def test_joined_reads_the_clock_and_any_break_now() -> None:
    # A join gets what has been sent (new_session catches up silently), and
    # the clock as it reads now.
    s = new(now=60.0)
    early = sessions.joined(s, 60.0)  # the clock started at 40, from 15:00
    assert [p.seq for p in early.plays] == [0, 1, 2]
    assert early.clock is not None
    assert (early.clock.clock, early.clock.running) == (880.0, True)
    assert early.brk is None

    s = new(now=300.0)
    mid = sessions.joined(s, 300.0)  # the home timeout, 256-330
    assert mid.brk is not None and (mid.brk.kind, mid.brk.side) == ("timeout", "home")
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


def test_trim_cuts_long_stops() -> None:
    trimmed = new(trim=True)
    assert trimmed.ats[-1] < TIMELINE.end - 1000  # halftime alone gives back 740
    assert trimmed.ats == sorted(trimmed.ats)


def test_eviction_drops_oldest_ended() -> None:
    live = sessions.Sessions()
    for i in range(sessions.KEEP + 3):
        s = sessions.new_session(f"s{i}", 1, TIMELINE, 1.0, False, 0.0, 0.0)
        s.ended = i < 5
        live.by_id[s.id] = s
    sessions.evict(live)
    assert len(live.by_id) == sessions.KEEP
    assert "s0" not in live.by_id and "s5" in live.by_id
