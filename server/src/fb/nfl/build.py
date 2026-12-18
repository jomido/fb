"""Source rows to a built game (timeline.Timeline). Pure.

The builder explains the game clock from the data; it never simulates the
rules. For every gap between two rows it knows how far the clock moved and how
much real time passed, and it places the running time by one rule:

- the clock runs while the ball is live (the play's real length, from
  end_clock_time; else as long as the down is drawn, plan.py; else
  DEFAULT_PLAY, for kicks);
- any further run-off happens just before the next snap (the clock restarting
  when the ball is set, or simply running throughout);
- in between, the clock is stopped, and the stop gets a reason from the row
  that caused it.

Plus what the data never states: quarter ends are placed where the clock ran
out, and the two-minute warning stops the clock at 2:00 (or at the end of the
play that crossed it).

Checks that the data obeys the method are facts (the clock, timeouts, scores):
a failed one means no build, and a list of reasons. Labels the data does not
state (why a stop happened, TV breaks) are warnings. Bump VERSION whenever
the output for the same source would change.

How nflverse data behaves (2016-2025), which the method relies on:

- play_id order is not the order of play: late and corrected rows are
  appended, even after END_GAME. Quarter, clock and time_of_day are right, so
  rows go by quarter, clock running down, then real time (`in_order`).
- A timeout or pre-snap foul row is stamped when announced, after the clock
  stopped: the stop before it is its own. Untimed timeouts are listed late;
  one goes where its timeouts-remaining fit (those are post-row).
- Comment rows keep their listed place; their quarter can be wrong.
- Some timestamps are garbage (hours out): one is trusted only if real time
  runs forward and the clock never beats it by more than TOLERANCE.
- No two-minute-warning rows exist (inferred). UNSPECIFIED no_play rows are
  pre-snap fouls. Only snaps carry the score (a foul row's can be stale). A
  timeout entered twice at one instant is a duplicate.
- Officials putting the clock back (once in ten seasons) is a reset: a higher
  reading, stamped soon after, that the quarter already showed (`segments`).

`fb audit --season N` measures all this: 2019 builds 267/267, 2025 284/285
(a timeout count of -1).
"""

from collections.abc import Callable, Collection, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import datetime
from itertools import groupby
from typing import Literal

from fb.nfl import transform
from fb.nfl.call import Alignment, PlayCall
from fb.nfl.complete import Styles
from fb.nfl.live import game_out, yardline_text
from fb.nfl.models import CatalogGame, Franchise, Play, PlayParticipant, RosterEntry, Stadium
from fb.nfl.plan import Planned, plan_game
from fb.nfl.tendencies import LEAGUE, Counts
from fb.nfl.text import describe
from fb.nfl.timeline import (
    Break,
    BreakKind,
    ClockMoment,
    ClockReset,
    ClockSpan,
    Downtime,
    DowntimeKind,
    DowntimeMoment,
    Moment,
    PlayMoment,
    SnapMoment,
    Stop,
    StopReason,
    Timeline,
)
from fb.nfl.wire import PlayerOut, PlayerRole, PlayOut, Side

VERSION = 74

# A down is sent this long before its snap: choreo.ts SET, the 45 ticks a strip
# shows its players set before the ball moves.
SNAP_LEAD = 0.75
DEFAULT_PLAY = 4.7  # seconds the ball is live, when nflverse lacks end_clock_time (median)
TOLERANCE = (
    2.5  # the clock may beat real time by this much (p99.5 of 2025 is 1.9s); +1s for coarse times
)
SLACK = 3.0  # a gap this close to the clock's run-off is one continuous run (timestamp noise)
BACKWARDS = 1.0  # real time may go backwards this much between rows (coarse times)
TV_BREAK = 100.0  # a stop this long, not otherwise explained, is a TV break
LONG_INJURY = 60.0  # an injury stop this long is a break
WARNING_AT = 120.0  # the two-minute warning
RESET_WITHIN = (
    600.0  # a clock reading going up this soon after the last is a reset (not a bad stamp)
)
QUARTER = 900

SNAPS = frozenset({
    "PASS", "RUSH", "SACK", "INTERCEPTION", "KICK_OFF", "PUNT", "FIELD_GOAL", "XP_KICK", "PAT2",
    "FUMBLE_RECOVERED_BY_OPPONENT", "FREE_KICK",
})  # fmt: skip

Kind = Literal["snap", "foul", "timeout", "start", "quarter_end", "game_end", "comment"]


class BuildError(Exception):
    """The data does not fit the method."""


@dataclass
class Placed:
    play: Play
    kind: Kind
    at: float = 0.0
    dur: float = 0.0  # seconds the ball was live


@dataclass
class Built:
    timeline: Timeline
    plans: dict[int, Planned] = field(default_factory=dict)  # each down as drawn, by play id
    undrawn: list[str] = field(default_factory=list)  # each down it can't draw: "play N: why"


@dataclass
class Failed:
    errors: list[str]
    warnings: list[str] = field(default_factory=list)


def in_full(result: Built | Failed) -> Built | Failed:
    """A build with a down it can't draw, as a failure: a game is played in full."""
    if isinstance(result, Built) and result.undrawn:
        return Failed([f"{u} (not drawn yet)" for u in result.undrawn], result.timeline.warnings)
    return result


def mmss(seconds: float) -> str:
    s = max(0, round(seconds))
    return f"{s // 60}:{s % 60:02d}"


def where(p: Play) -> str:
    return f"Q{p.qtr} {mmss(p.clock or 0)} (play {p.play_id})"


def kind_of(p: Play) -> Kind:
    t = p.play_type_nfl
    if t in SNAPS:
        return "snap"
    if t in ("PENALTY", "UNSPECIFIED"):
        # Pre-snap fouls cancel the play; anything else is a play (fakes from kick formation).
        if p.play_type == "no_play":
            return "foul"
        if p.play_type is not None:
            return "snap"
    match t:
        case "TIMEOUT":
            return "timeout"
        case "GAME_START":
            return "start"
        case "END_QUARTER":
            return "quarter_end"
        case "END_GAME":
            return "game_end"
        case "COMMENT":
            return "comment"
    raise BuildError(f"{where(p)}: unknown row type {t!r} (play_type {p.play_type!r})")


def duration(p: Play, kind: Kind, drawn: Mapping[int, float]) -> float:
    """The ball's live time: the record's, else as the play is drawn, else
    the median. The drawn whistle may be up to a second off the record's
    (complete.BEND): the clock keeps the record's, which says when a quarter
    ran out."""
    if kind != "snap":
        return 0.0
    live = transform.live_time(p)
    return live if live is not None else drawn.get(p.play_id, DEFAULT_PLAY)


def deduplicated(plays: Sequence[Play], warnings: list[str]) -> list[Play]:
    """Without timeout rows entered twice: one at the very instant of another."""
    seen: set[object] = set()
    out: list[Play] = []
    for p in plays:
        if p.play_type_nfl == "TIMEOUT" and p.wallclock is not None:
            if p.wallclock in seen:
                warnings.append(f"{where(p)}: a second timeout at the same instant; dropped")
                continue
            seen.add(p.wallclock)
        out.append(p)
    return out


def _one_less(before: Sequence[Play], t: Play) -> bool:
    """Do a timeout row's counts fit after these rows (one team, one fewer)?"""
    prev = next(
        (
            (p.home_timeouts, p.away_timeouts)
            for p in reversed(before)
            if p.home_timeouts is not None and p.away_timeouts is not None
            and p.play_type_nfl != "COMMENT"
        ),
        None,
    )  # fmt: skip
    if prev is None or t.home_timeouts is None or t.away_timeouts is None:
        return True
    return sorted((prev[0] - t.home_timeouts, prev[1] - t.away_timeouts)) == [0, 1]


def in_order(plays: Sequence[Play]) -> tuple[list[Play], set[int]]:
    """Rows in the order they happened.

    nflverse's order (play_id) is not to be trusted: rows entered late or
    corrected are appended, sometimes after the game's end, and a timeout is
    listed after the snap it preceded. Their quarter, clock and real time are
    right, so: quarters in order, the clock running down within one, and at
    one clock reading nflverse's order, except that rows with a real time go
    by it. Rows without a clock reading (comments) stay where they are listed,
    in the quarter of the row before (their own can be wrong). A clock reset
    starts a new stretch of the quarter (`segments`); the rows that begin one
    come back by position, as the second value.
    """
    rows: list[Play] = []
    qtr, clock = 1, QUARTER
    for p in plays:
        if p.clock is not None:
            qtr, clock = p.qtr or qtr, p.clock
        rows.append(p.model_copy(update={"qtr": qtr, "clock": clock}))
    segment = segments(rows)
    order = sorted(
        range(len(rows)), key=lambda i: (rows[i].qtr or 0, segment[i], -(rows[i].clock or 0))
    )
    out: list[Play] = []
    resets: set[int] = set()
    stretch: tuple[int | None, int] = (None, 0)
    for (q, seg, _), group in groupby(
        ((rows[i], segment[i]) for i in order), key=lambda x: (x[0].qtr, x[1], x[0].clock)
    ):
        same = [p for p, _ in group]
        if stretch[0] == q and stretch[1] != seg:
            resets.add(len(out))
        stretch = (q, seg)
        timed = iter(sorted((p for p in same if p.wallclock), key=lambda p: p.wallclock or 0))
        same = [next(timed) if p.wallclock else p for p in same]
        # An untimed timeout can be listed late, after the snap it preceded:
        # it stays where it is if its counts fit there, else it goes back to
        # the latest place at this clock reading where they do.
        for t in [p for p in same if p.play_type_nfl == "TIMEOUT" and not p.wallclock]:
            i = same.index(t)
            rest = same[:i] + same[i + 1 :]
            at = next((j for j in range(i, -1, -1) if _one_less(out + rest[:j], t)), i)
            same = [*rest[:at], t, *rest[at:]]
        out += same
    return [p.model_copy(update={"seq": seq}) for seq, p in enumerate(out)], resets


def segments(rows: Sequence[Play]) -> list[int]:
    """Which stretch of clock each row (in listed order) belongs to: a new one
    starts where the officials reset the clock, i.e. a reading higher than the
    last, stamped shortly after it, and one the quarter has shown before (the
    clock goes back to where it should have stopped). A late-entered row reads
    higher too, but is stamped earlier; a mistyped one rarely matches an
    earlier reading. A row listed after a reset but stamped before it belongs
    to the stretch before."""
    out: list[int] = []
    cut: list[datetime] = []  # when each stretch's last row before a reset was stamped
    last: Play | None = None
    shown: set[tuple[int | None, int | None]] = set()  # (quarter, clock) seen so far
    for p in rows:
        if (
            p.wallclock and last and last.wallclock and last.qtr == p.qtr
            and (p.clock or 0) > (last.clock or 0)
            and (p.qtr, p.clock) in shown
            and 0 < (p.wallclock - last.wallclock).total_seconds() <= RESET_WITHIN
        ):  # fmt: skip
            cut.append(last.wallclock)
        shown.add((p.qtr, p.clock))
        seg = len(cut)
        while seg and p.wallclock and p.wallclock < cut[seg - 1]:
            seg -= 1
        out.append(seg)
        if p.wallclock and seg == len(cut):
            last = p
    return out


def coarse(p: Play) -> bool:
    """A whole-second timestamp: hand-entered, and less reliable."""
    return p.wallclock is not None and p.wallclock.microsecond == 0


def fits(x: Placed, y: Play, y_at: float) -> bool:
    """Can y happen at y_at, after x? Real time runs forward, and the clock never beats it."""
    slack = TOLERANCE + (1.0 if coarse(x.play) or coarse(y) else 0.0)
    if y_at < x.at - BACKWARDS:
        return False
    if x.play.qtr != y.qtr:
        return True
    return float((x.play.clock or 0) - (y.clock or 0)) <= y_at - x.at + slack


def place(
    plays: Sequence[Play], warnings: list[str], drawn: Mapping[int, float] | None = None
) -> list[Placed]:
    """Each row on the broadcast time axis (seconds from the first timed row).

    A timestamp is trusted when it fits the row before and doesn't break the
    next timed row (which fits without it). An untrusted one, and untimed rows,
    go where the clock implies: after the row before, once its run-off and its
    play are done. Repairs are warnings.
    """
    rows = [Placed(p, kind_of(p)) for p in plays]
    for r in rows:
        r.dur = duration(r.play, r.kind, drawn or {})
    # Time zero is the first timed row, as listed: a garbage stamp elsewhere
    # (hours early) must not move it.
    t0 = next((r.play.wallclock for r in rows if r.play.wallclock), None)
    if t0 is None:
        raise BuildError("no row has a real time")

    def raw(p: Play) -> float | None:
        return (p.wallclock - t0).total_seconds() if p.wallclock else None

    for i, r in enumerate(rows):
        prev = rows[i - 1] if i else None
        at = raw(r.play)
        if prev is None:
            r.at = at or 0.0
            continue
        nxt = next((x.play for x in rows[i + 1 :] if x.play.wallclock), None)
        nxt_at = raw(nxt) if nxt else None
        if at is not None:
            here = Placed(r.play, r.kind, at, r.dur)
            breaks_next = (
                nxt is not None and nxt_at is not None
                and not fits(here, nxt, nxt_at) and fits(prev, nxt, nxt_at)
            )  # fmt: skip
            if fits(prev, r.play, at) and not breaks_next:
                r.at = max(at, prev.at)
                continue
            warnings.append(f"{where(r.play)}: its real time does not fit; placed by the clock")
        if r.kind == "comment":
            r.at = nxt_at if r.play.resumed and nxt_at is not None else prev.at + prev.dur
        else:
            ran = (
                float((prev.play.clock or 0) - (r.play.clock or 0))
                if prev.play.qtr == r.play.qtr
                else 0.0
            )
            r.at = prev.at + max(ran, prev.dur)
        if nxt is not None and nxt_at is not None and r.at > nxt_at and fits(prev, nxt, nxt_at):
            r.at = nxt_at
        r.at = max(r.at, prev.at)
    return rows


def quarter_length(game: CatalogGame, qtr: int) -> set[int]:
    if qtr <= 4:
        return {QUARTER}
    # Regular-season overtime has been 10 minutes since 2017; playoff overtime is 15.
    return {600} if game.game_type == "REG" and game.season >= 2017 else {QUARTER}


def stop_reason(r: Placed) -> StopReason:
    p = r.play
    if r.kind == "timeout":
        return "timeout"
    if r.kind == "foul":
        return "foul"
    if r.kind == "comment":
        return "suspension"
    if p.replay:
        return "review"
    if (
        p.touchdown
        or p.safety
        or p.field_goal_result == "made"
        or p.play_type_nfl in ("XP_KICK", "PAT2")
    ):
        return "score"
    if p.penalty:
        return "foul"
    if p.incomplete_pass:
        return "incomplete"
    if p.out_of_bounds:
        return "out_of_bounds"
    if (
        p.interception
        or p.fumble_lost
        or p.fourth_down_failed
        or p.play_type_nfl in ("PUNT", "KICK_OFF", "FIELD_GOAL")
    ):
        return "change_of_possession"
    if p.qb_spike:
        return "spike"
    if p.injury:
        return "injury"
    return "unknown"


@dataclass
class Gap:
    spans: list[ClockSpan]
    warning_at: float | None = None  # the two-minute warning, if it fell in this gap


def gap(a: Placed, b: Placed, warn: bool) -> Gap:
    """How the clock ran between two rows of one quarter."""
    qtr, ca, cb = a.play.qtr or 0, float(a.play.clock or 0), float(b.play.clock or 0)
    dc, dw = ca - cb, b.at - a.at
    if dc < 0:
        raise BuildError(f"{where(b.play)}: the clock went up, from {mmss(ca)} to {mmss(cb)}")
    if dc > dw + TOLERANCE + (1.0 if coarse(a.play) or coarse(b.play) else 0.0):
        raise BuildError(f"{where(b.play)}: the clock ran {dc:.0f}s in {dw:.1f}s of real time")
    if dc == 0:
        return Gap([])

    def span(start: float, end: float, c_from: float, c_to: float) -> ClockSpan:
        return ClockSpan(qtr=qtr, start=start, end=end, clock_from=c_from, clock_to=c_to)

    if dw - dc <= SLACK:
        spans = [span(a.at, b.at, ca, cb)]  # one run, snap to snap
    elif b.kind in ("timeout", "foul"):
        # The clock ran on from the snap until the timeout or the foul stopped
        # it; the row is stamped later, once it is announced.
        spans = [span(a.at, a.at + dc, ca, cb)]
    else:
        live = min(a.dur, dc)
        rest = dc - live
        spans = []
        if live > 0:
            spans.append(span(a.at, a.at + live, ca, ca - live))
        if rest > 0:
            spans.append(span(b.at - rest, b.at, ca - live, cb))

    if not (warn and ca > WARNING_AT >= cb):
        return Gap(spans)
    if a.kind == "snap" and stop_reason(a) == "unknown":
        # Nothing stopped the clock after the play: it ran on from the snap and
        # stopped at 2:00, or at the end of the play if the ball was still live.
        reach = a.at + (ca - WARNING_AT)
        cut = min(max(reach, a.at + a.dur), b.at)
        cut_clock = max(ca - (cut - a.at), cb)
        kept = [span(a.at, cut, ca, cut_clock)]
        left = cut_clock - cb
        if left > 0:
            kept.append(span(max(cut, b.at - left), b.at, cut_clock, cb))
        return Gap(kept, warning_at=cut)
    # The two-minute warning: the clock stops at 2:00, or at the end of a play
    # that was live when it got there. Any later run-off restarts before the snap.
    for i, s in enumerate(spans):
        if not s.clock_from > WARNING_AT >= s.clock_to:
            continue
        rate = (s.end - s.start) / (s.clock_from - s.clock_to)
        t = s.start + (s.clock_from - WARNING_AT) * rate
        play_end = a.at + a.dur
        cut = min(s.end, play_end) if a.kind == "snap" and t < play_end else t
        cut_clock = s.clock_from - (cut - s.start) / rate
        kept = (
            [*spans[:i], span(s.start, cut, s.clock_from, cut_clock)]
            if cut > s.start
            else spans[:i]
        )
        left = cut_clock - cb
        if left > 0:
            kept.append(span(max(cut, b.at - left), b.at, cut_clock, cb))
        return Gap(kept, warning_at=cut)
    return Gap(spans)


def stopped(spans: Sequence[ClockSpan], start: float, end: float) -> list[tuple[float, float]]:
    """The stretches of [start, end] when no span ran."""
    out: list[tuple[float, float]] = []
    t = start
    for s in sorted(spans, key=lambda s: s.start):
        if s.start > t:
            out.append((t, s.start))
        t = max(t, s.end)
    if end > t:
        out.append((t, end))
    return [(a, b) for a, b in out if b - a > 0.5]


def side_of(game: CatalogGame, key: str | None) -> Side | None:
    return "home" if key == game.home else "away" if key == game.away else None


def check_timeouts(
    game: CatalogGame, rows: Sequence[Placed], warnings: list[str]
) -> list[tuple[int, int] | None]:
    """Timeouts remaining after each row, checked: they drop by one on a team's
    timeout (or a lost challenge), and reset only at the half and in overtime."""
    out: list[tuple[int, int] | None] = []
    state: tuple[int, int] | None = None
    last_qtr = 0
    for r in rows:
        p = r.play
        q = p.qtr or last_qtr
        reset = (q != last_qtr and q in (1, 3)) or (q >= 5 and q != last_qtr)
        last_qtr = q
        if p.home_timeouts is None or p.away_timeouts is None or r.kind == "comment":
            out.append(state)  # comments can carry stale counts
            continue
        new = (p.home_timeouts, p.away_timeouts)
        if not all(0 <= n <= 3 for n in new):
            raise BuildError(f"{where(p)}: timeouts remaining out of range: {new}")
        if state is None or reset:
            state = new
            out.append(state)
            continue
        drop = (state[0] - new[0], state[1] - new[1])
        if r.kind == "timeout":
            side = side_of(game, p.timeout_team)
            expect = (1, 0) if side == "home" else (0, 1) if side == "away" else (0, 0)
            if drop == (0, 0) and expect != (0, 0):
                warnings.append(f"{where(p)}: a timeout by {side} was not charged")
            elif drop != expect:
                raise BuildError(
                    f"{where(p)}: a timeout by {side or 'officials'} "
                    f"moved timeouts {state} -> {new}"
                )
        elif drop != (0, 0):
            if not all(d in (0, 1) for d in drop):
                raise BuildError(
                    f"{where(p)}: timeouts changed without a timeout: {state} -> {new}"
                )
            # A lost challenge costs one; any other is a timeout row that is missing.
            if sum(drop) > (1 if p.replay else 0):
                warnings.append(f"{where(p)}: a timeout was charged with no timeout row")
        state = new
        out.append(state)
    return out


def check_scores(game: CatalogGame, rows: Sequence[Placed]) -> list[tuple[int, int]]:
    """The score after each row. Only snaps carry it (other rows, fouls
    included, can be stale: no play, no points). It never goes down, and it
    ends at the catalog's final score."""
    score = (0, 0)
    out: list[tuple[int, int]] = []
    for r in rows:
        p = r.play
        if r.kind == "snap" and p.home_score is not None and p.away_score is not None:
            new = (p.home_score, p.away_score)
            if new[0] < score[0] or new[1] < score[1]:
                raise BuildError(f"{where(p)}: the score went down, {score} -> {new}")
            score = new
        out.append(score)
    final = (game.home_score, game.away_score)
    if final != score:
        raise BuildError(
            f"the plays end {score[0]}-{score[1]}, the result was {final[0]}-{final[1]}"
        )
    return out


def build(
    game: CatalogGame,
    source: list[transform.Row],
    franchises: Mapping[str, Franchise],
    stadium: Stadium | None,
    name_of: Callable[[str], tuple[str, str] | None],
    roster: Sequence[RosterEntry] = (),
    styles: Mapping[str, Counts] | None = None,
) -> Built | Failed:
    """The game as fb plays it, or why it can't be built. `name_of` gives a
    person's fictional (full, short) name; `styles` the season's tendencies
    by franchise key, the league's as tendencies.LEAGUE."""
    plays, parts = transform.game_plays(list(source))
    warnings: list[str] = []
    undrawn: list[str] = []
    try:
        ordered, reset_rows = in_order(deduplicated(plays, warnings))
        plans = plan_downs(game, source, ordered, roster, styles or {}, warnings, undrawn)
        rows = place(ordered, warnings, {k: v.length for k, v in plans.items()})
        timeouts = check_timeouts(game, rows, warnings)
        scores = check_scores(game, rows)
        spans, resets, stops, breaks, warns = clock(game, rows, reset_rows)
        warnings += warns
    except BuildError as e:
        return Failed([str(e)], warnings)

    roster_out, refs = players(game, parts, roster, name_of)
    by_play: dict[int, list[PlayParticipant]] = {}
    for part in parts:
        by_play.setdefault(part.play_id, []).append(part)
    nick = {k: f.nickname for k, f in franchises.items()}
    abbrs = {k: f.abbr for k, f in franchises.items()}

    plays_out: list[PlayOut] = []
    for i, r in enumerate(rows):
        p = r.play
        mine = [x for x in by_play.get(p.play_id, []) if x.person_id in refs]
        who = {x.role: short for x in mine if (short := (name_of(x.person_id) or ("", ""))[1])}
        t = timeouts[i]
        plays_out.append(
            PlayOut(
                seq=p.seq,
                qtr=p.qtr,
                clock=p.clock,
                down=p.down,
                distance=p.ydstogo,
                yardline=yardline_text(p.yardline_100, p.posteam, p.defteam, abbrs),
                possession=side_of(game, p.posteam),
                kind=(p.play_type_nfl or p.play_type or "play").lower(),
                text=describe(p, who, nick),
                yards=p.yards_gained,
                scoring=(
                    p.touchdown
                    or p.safety
                    or p.field_goal_result == "made"
                    or p.extra_point_result == "good"
                    or p.two_point_conv_result == "success"
                ),
                home_score=scores[i][0],
                away_score=scores[i][1],
                home_wp=p.home_wp,
                home_timeouts=t[0] if t else None,
                away_timeouts=t[1] if t else None,
                players=[PlayerRole(ref=refs[x.person_id], role=x.role) for x in mine],
            )
        )

    calls = {
        i: on_the_wire(plans[r.play.play_id], refs, r.play.seq) if r.play.play_id in plans else None
        for i, r in enumerate(rows)
        if r.play.play_id in plans or (r.kind == "snap" and r.dur > 0)
    }
    downtime = downtime_of(stops, breaks)
    moments = moments_of(rows, spans, downtime, resets, calls)
    return Built(
        Timeline(
            version=VERSION,
            game=game_out(game, franchises, stadium),
            roster=roster_out,
            plays=plays_out,
            moments=moments,
            clock=spans,
            resets=resets,
            stops=stops,
            breaks=breaks,
            downtime=downtime,
            warnings=warnings,
            end=max((m.at for m in moments), default=0.0),
        ),
        plans,
        undrawn,
    )


def on_the_wire(planned: Planned, refs: Mapping[str, str], seq: int) -> PlayCall:
    """A planned down as a client gets it: its id the play's seq, each player
    the record names as his per-game ref. Never a gsis id or a play_id."""
    call, people = planned.done.call, planned.done.people

    def named(units: list[Alignment]) -> list[Alignment]:
        return [a.model_copy(update={"player": refs.get(people.get(a.slot, ""))}) for a in units]

    return call.model_copy(
        update={
            "id": str(seq),
            "offense": call.offense.model_copy(update={"players": named(call.offense.players)}),
            "defense": call.defense.model_copy(update={"players": named(call.defense.players)}),
        }
    )


def plan_downs(
    game: CatalogGame,
    source: Sequence[transform.Row],
    ordered: Sequence[Play],
    roster: Sequence[RosterEntry],
    styles: Mapping[str, Counts],
    warnings: list[str],
    undrawn: list[str] | None = None,
) -> dict[int, Planned]:
    """Each down completed in the order of play (plan.py), seeded by the game."""
    by_id = {int(float(r["play_id"])): r for r in source}
    league = styles.get(LEAGUE, {})

    def styles_for(offense: str | None, defense: str | None) -> Styles:
        return Styles(styles.get(offense or "", {}), styles.get(defense or "", {}), league)

    rows = [by_id[p.play_id] for p in ordered if p.play_id in by_id]
    return plan_game(rows, roster, styles_for, game.game_id, warnings, undrawn)


def clock(
    game: CatalogGame, rows: Sequence[Placed], reset_rows: Collection[int] = ()
) -> tuple[list[ClockSpan], list[ClockReset], list[Stop], list[Break], list[str]]:
    """The running clock, its resets, every stop with its reason, and the breaks.
    `reset_rows` are the rows (by position) where the officials have reset the
    clock: it jumps there, from wherever it stood."""
    spans: list[ClockSpan] = []
    resets: list[ClockReset] = []
    stops: list[Stop] = []
    breaks: list[Break] = []
    warnings: list[str] = []
    warned: set[int] = set()
    seen_quarters: set[int] = set()
    suspended_at: float | None = None

    for i, r in enumerate(rows):
        p = r.play
        q = p.qtr or 0
        if r.kind not in ("start", "comment") and q not in seen_quarters:
            seen_quarters.add(q)
            if p.clock not in quarter_length(game, q):
                raise BuildError(f"{where(p)}: quarter {q} starts at {mmss(p.clock or 0)}")
        if r.kind == "comment":
            if p.suspended:
                suspended_at = r.at
            elif p.resumed and suspended_at is not None:
                breaks.append(Break(kind="suspension", start=suspended_at, end=r.at))
                suspended_at = None
        if i + 1 == len(rows):
            break
        b = rows[i + 1]
        if r.kind == "start" or b.kind == "start":
            continue
        if (b.play.qtr or 0) != q:
            if r.kind != "quarter_end" or (p.clock or 0) != 0:
                raise BuildError(f"{where(p)}: quarter {q} does not end at 0:00")
            reason: StopReason = "halftime" if q == 2 else "quarter_end"
            stops.append(Stop(qtr=q, start=r.at, end=b.at, reason=reason))
            kind: BreakKind = "halftime" if q == 2 else "quarter"
            if b.at > r.at:
                breaks.append(Break(kind=kind, start=r.at, end=b.at))
            continue
        if i + 1 in reset_rows:
            c_from, c_to = float(p.clock or 0), float(b.play.clock or 0)
            resets.append(ClockReset(qtr=q, at=b.at, clock_from=c_from, clock_to=c_to))
            warnings.append(f"{where(b.play)}: the clock was reset from {mmss(c_from)}")
            why = stop_reason(r)
            stops.append(
                Stop(qtr=q, start=r.at, end=b.at, reason="clock_reset" if why == "unknown" else why)
            )
            continue
        warn = q in (2, 4) or q >= 5
        g = gap(r, b, warn and q not in warned)
        spans += g.spans
        for s, e in stopped(g.spans, r.at, b.at):
            why: StopReason = (
                "two_minute_warning" if g.warning_at is not None and abs(s - g.warning_at) < 0.01
                else stop_reason(r)
            )  # fmt: skip
            if why == "unknown" and b.kind in ("timeout", "foul") and abs(e - b.at) < 0.01:
                why = stop_reason(b)  # an in-bounds play, then a timeout or a foul stopped it
            elif why == "unknown" and b.kind in ("quarter_end", "game_end") and not b.play.clock:
                why = "quarter_end"  # the clock ran out during the play
            caller = r if r.kind == "timeout" else b
            side = side_of(game, caller.play.timeout_team) if why == "timeout" else None
            last = stops[-1] if stops else None
            joins = last and why == "timeout" and (last.reason, last.side) == (why, side)
            if joins and last and abs(last.end - s) < 0.01:
                last.end = e  # one stop, across the timeout's own row
                continue
            stops.append(Stop(qtr=q, start=s, end=e, reason=why, side=side))
            if why == "unknown":
                warnings.append(
                    f"{where(p)}: the clock stopped {e - s:.0f}s after it, reason unknown"
                )
        if g.warning_at is not None:
            warned.add(q)
            nxt = next((x.at for x in rows[i + 1 :] if x.kind in ("snap", "foul")), b.at)
            breaks.append(Break(kind="two_minute_warning", start=g.warning_at, end=nxt))

    for s in stops:
        length = s.end - s.start
        match s.reason:
            case "timeout":
                breaks.append(Break(kind="timeout", start=s.start, end=s.end, side=s.side))
            case "review":
                breaks.append(Break(kind="review", start=s.start, end=s.end))
            case "injury" if length >= LONG_INJURY:
                breaks.append(Break(kind="injury", start=s.start, end=s.end))
            case (
                "score"
                | "change_of_possession"
                | "foul"
                | "incomplete"
                | "out_of_bounds"
                | "unknown"
            ) if length >= TV_BREAK:
                breaks.append(Break(kind="tv", start=s.start, end=s.end, inferred=True))
            case _:
                pass
    breaks.sort(key=lambda b: b.start)
    return spans, resets, stops, breaks, warnings


# What a stated break makes its stop; an inferred TV break names only an unknown one.
BREAK_DOWNTIME: dict[BreakKind, DowntimeKind] = {
    "halftime": "halftime",
    "quarter": "end-of-quarter",
    "timeout": "timeout",
    "two_minute_warning": "two-minute-warning",
    "review": "review",
    "injury": "injury",
    "suspension": "suspension",
    "tv": "tv-break",
}
# What a stop is by its reason, when no break names it.
REASON_DOWNTIME: dict[StopReason, DowntimeKind] = {
    "timeout": "timeout",
    "foul": "penalty",
    "score": "score",
    "incomplete": "incomplete-pass",
    "out_of_bounds": "out-of-bounds",
    "change_of_possession": "change-of-possession",
    "spike": "spike",
    "review": "review",
    "injury": "injury",
    "two_minute_warning": "two-minute-warning",
    "quarter_end": "end-of-quarter",
    "halftime": "halftime",
    "suspension": "suspension",
    "clock_reset": "clock-reset",
    "unknown": "unknown",
}


def downtime_of(stops: Sequence[Stop], breaks: Sequence[Break]) -> list[Downtime]:
    """Each stop as one period of down time, named by the break the record
    states inside it, else by its reason; an inferred TV break names a stop
    only when its reason is unknown (a score is a fact, a commercial a guess)."""
    out: list[Downtime] = []
    for s in stops:
        inside = [b for b in breaks if b.start < s.end and b.end > s.start]
        stated = [b for b in inside if not b.inferred]
        key = REASON_DOWNTIME[s.reason]
        side = s.side
        if stated:
            key, side = BREAK_DOWNTIME[stated[0].kind], stated[0].side or side
        elif inside and s.reason == "unknown":
            key = BREAK_DOWNTIME[inside[0].kind]
        out.append(Downtime(key=key, start=s.start, end=s.end, qtr=s.qtr, side=side))
    return out


def players(
    game: CatalogGame,
    parts: Sequence[PlayParticipant],
    roster: Sequence[RosterEntry],
    name_of: Callable[[str], tuple[str, str] | None],
) -> tuple[list[PlayerOut], dict[str, str]]:
    """Everyone in the game as an opaque per-game ref (p1, p2...), with their fictional names."""
    entries = {
        r.person_id: r for r in roster if r.season == game.season and side_of(game, r.franchise)
    }
    ids = sorted({p.person_id for p in parts} | set(entries))
    named = [(pid, n) for pid in ids if (n := name_of(pid))]
    refs = {pid: f"p{i + 1}" for i, (pid, _) in enumerate(named)}
    out = [
        PlayerOut(
            ref=refs[pid],
            side=side_of(game, entries[pid].franchise) if pid in entries else None,
            name=full,
            short=short,
            number=entries[pid].number if pid in entries else None,
            position=entries[pid].position if pid in entries else None,
        )
        for pid, (full, short) in named
    ]
    return out, refs


def moments_of(
    rows: Sequence[Placed],
    spans: Sequence[ClockSpan],
    downtime: Sequence[Downtime],
    resets: Sequence[ClockReset] = (),
    calls: Mapping[int, PlayCall | None] | None = None,
) -> list[Moment]:
    """What a session sends, in order. At one instant: down time ends, the
    clock changes, plays land, downs are about to be snapped, then down time
    starts.
    A down in `calls` (by row) is sent SNAP_LEAD before its snap, never before
    the play ahead of it lands; its call is None when it is not drawn."""
    ranked: list[tuple[float, float, Moment]] = []
    landed = 0.0
    for i, r in enumerate(rows):
        nxt = rows[i + 1].at if i + 1 < len(rows) else r.at + r.dur
        if i in (calls or {}):
            at = min(r.at, max(r.at - SNAP_LEAD, landed))
            snap = SnapMoment(at=0, snap=r.at, play=i, call=(calls or {})[i], live=r.dur)
            ranked.append((at, 2.5, snap))
        landed = min(r.at + r.dur, max(nxt, r.at))
        ranked.append((landed, 2, PlayMoment(at=0, play=i)))
    first_of_quarter: dict[int, Placed] = {}
    for r in rows:
        if r.kind not in ("start", "comment") and r.play.qtr:
            first_of_quarter.setdefault(r.play.qtr, r)
    for q, r in first_of_quarter.items():
        ranked.append(
            (r.at, 1, ClockMoment(at=0, qtr=q, clock=float(r.play.clock or 0), running=False))
        )
    # Before the spans: at one instant a reset comes first, then the clock may start.
    for x in resets:
        ranked.append((x.at, 1, ClockMoment(at=0, qtr=x.qtr, clock=x.clock_to, running=False)))
    last: ClockSpan | None = None
    for s in sorted(spans, key=lambda s: s.start):
        joined = (
            last is not None
            and abs(last.end - s.start) < 1e-6
            and abs(last.clock_to - s.clock_from) < 1e-6
        )
        if joined:
            ranked.pop()  # the stop that the previous span ended with
        else:
            ranked.append(
                (s.start, 1, ClockMoment(at=0, qtr=s.qtr, clock=s.clock_from, running=True))
            )
        ranked.append((s.end, 1, ClockMoment(at=0, qtr=s.qtr, clock=s.clock_to, running=False)))
        last = s
    for d in downtime:
        ranked.append((d.start, 3, DowntimeMoment(at=0, key=d.key, side=d.side, started=True)))
        ranked.append((d.end, 0, DowntimeMoment(at=0, key=d.key, side=d.side, started=False)))
    ranked.sort(key=lambda x: (x[0], x[1]))
    out: list[Moment] = []
    for at, _, m in ranked:
        m.at = at
        out.append(m)
    return out
