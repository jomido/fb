"""The runner, in fake time."""

import asyncio
from datetime import UTC, datetime, timedelta

from fb.messages import PlayEvent, ServerMessage, SessionEnded
from fb.nfl import sessions
from fb.nfl.live import GameView
from fb.nfl.wire import GameOut, PlayOut, TeamOut

T0 = datetime(2025, 9, 7, 17, 0, tzinfo=UTC)
TEAM = TeamOut(city="Burrford", nickname="Drovers", abbr="BRR")


def view(gaps: list[float]) -> GameView:
    clocks, t = [], 0.0
    for g in gaps:
        t += g
        clocks.append(T0 + timedelta(seconds=t))
    plays = [
        PlayOut(
            seq=i,
            qtr=1,
            clock=900,
            down=None,
            distance=None,
            yardline=None,
            possession=None,
            kind="run",
            text=f"play {i}",
            yards=0,
            scoring=False,
            home_score=0,
            away_score=0,
            home_wp=None,
            players=[],
        )
        for i in range(len(gaps))
    ]
    game = GameOut(ref="r", season=2025, week=1, stage="regular", home=TEAM, away=TEAM)
    return GameView(game=game, roster=[], plays=plays, wallclocks=list(clocks))


class FakeTime:
    def __init__(self) -> None:
        self.now = 0.0
        self.log: list[tuple[float, str]] = []
        self.on_sleep = lambda: None

    def clock(self) -> float:
        return self.now

    async def sleep(self, seconds: float) -> None:
        self.now += seconds
        self.on_sleep()
        await asyncio.sleep(0)

    async def send(self, s: sessions.LiveSession, m: ServerMessage) -> None:
        label = (
            f"play {m.play.seq}"
            if isinstance(m, PlayEvent)
            else "ended"
            if isinstance(m, SessionEnded)
            else "?"
        )
        self.log.append((round(self.now, 2), label))


def test_plays_arrive_on_their_offsets_then_the_session_ends() -> None:
    t = FakeTime()
    s = sessions.new_session("s1", view([0, 30, 45]), speed=1.0, trim=False, now=0.0)
    asyncio.run(sessions.run(s, t.clock, t.sleep, t.send))
    assert t.log == [(0.0, "play 0"), (30.0, "play 1"), (75.0, "play 2"), (75.0, "ended")]
    assert s.ended and s.emitted == 3


def test_speed_scales_time() -> None:
    t = FakeTime()
    s = sessions.new_session("s1", view([0, 30, 45]), speed=3.0, trim=False, now=0.0)
    asyncio.run(sessions.run(s, t.clock, t.sleep, t.send))
    assert [at for at, _ in t.log] == [0.0, 10.0, 25.0, 25.0]


def test_speed_change_mid_session_keeps_position() -> None:
    t = FakeTime()
    s = sessions.new_session("s1", view([0, 40, 40]), speed=1.0, trim=False, now=0.0)

    def speed_up() -> None:
        if t.now >= 20 and s.speed == 1.0:
            sessions.set_speed(s, 4.0, t.now)

    t.on_sleep = speed_up
    asyncio.run(sessions.run(s, t.clock, t.sleep, t.send))
    # 20 s at 1x reaches game-second 20. The 20 left to play 1 take 5 s at 4x; 40 more take 10 s.
    assert [at for at, _ in t.log] == [0.0, 25.0, 35.0, 35.0]


def test_joined_never_includes_future_plays() -> None:
    s = sessions.new_session("s1", view([0, 30, 45]), speed=1.0, trim=False, now=0.0)
    s.emitted = 1
    message = sessions.joined(s)
    assert [p.seq for p in message.plays] == [0]
    assert message.session.plays_total == 3 and not message.session.ended


def test_eviction_drops_oldest_ended() -> None:
    live = sessions.Sessions()
    for i in range(sessions.KEEP + 3):
        s = sessions.new_session(f"s{i}", view([0]), 1.0, False, 0.0)
        s.ended = i < 5
        live.by_id[s.id] = s
    sessions.evict(live)
    assert len(live.by_id) == sessions.KEEP
    assert "s0" not in live.by_id and "s5" in live.by_id


def test_restore_carries_on_from_the_saved_position() -> None:
    s = sessions.restore(
        "s1", view([0, 30, 45]), 2.0, False, position=40.0, emitted=2, ended=False, now=500.0
    )
    assert sessions.position_of(s, 500.0) == 40.0
    assert sessions.position_of(s, 505.0) == 50.0  # 5 s at 2x
    t = FakeTime()
    t.now = 500.0
    asyncio.run(sessions.run(s, t.clock, t.sleep, t.send))
    # play 2 sits at 75: 35 game-seconds on, 17.5 s at 2x. Plays 0 and 1 are not resent.
    assert t.log == [(517.5, "play 2"), (517.5, "ended")]


def test_runner_saves_after_plays_periodically_and_at_the_end() -> None:
    t = FakeTime()
    saves: list[tuple[float, int, bool]] = []
    s = sessions.new_session("s1", view([0, 30]), speed=1.0, trim=False, now=0.0)

    def save(x: sessions.LiveSession) -> None:
        saves.append((round(t.now, 2), x.emitted, x.ended))

    asyncio.run(sessions.run(s, t.clock, t.sleep, t.send, save=save))
    assert saves[0] == (0.0, 1, False)  # straight after play 0
    periodic = [at for at, n, _ in saves[1:-1] if n == 1]
    assert periodic and all(
        b - a >= sessions.SAVE_EVERY for a, b in zip([0.0, *periodic], periodic, strict=False)
    )
    assert saves[-1] == (30.0, 2, True)
