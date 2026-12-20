"""The lab's library: built games as the client sees them, and an index of their downs
to search. Pure: `fb library` (cli.py) builds the games into a database of its own,
never fb.db, so the live game picker is unchanged, and writes what these return in
`FB_LIBRARY` (config.Settings.library: ~/.local/share/fb/library, never the repo):
`index.json` and `games/REF.json`. Only the web's dev server serves them
(web/scripts/library.ts); the API never does. Their shapes are in OpenAPI for the web.

A game's record is everything a client would hold by its end (wire.GameRecord). The
index has one entry per down the record can tell (wire.DownEntry): raw facts only, the
`Down` without its men, plus the situation at the snap that the play itself does not
carry (the score, which a play holds as it stands after it). The lab does the filtering.
`scores.json` holds each game's score as it went (wire.GameScores), for the Scores page.
"""

from collections.abc import Iterable

from fb.nfl.sessions import downs_out
from fb.nfl.timeline import Timeline
from fb.nfl.wire import DownEntry, GameRecord, GameScores, PlayOut, ScorePoint, Side


def game_record(timeline: Timeline) -> GameRecord:
    """A built game as a client holds it at the end."""
    return GameRecord(
        game=timeline.game,
        roster=timeline.roster,
        plays=timeline.plays,
        downs=downs_out(timeline),
    )


def margin(before: PlayOut | None, offense: Side | None) -> int | None:
    """The offense's score less the defense's, as it stood after the play `before`
    (none before the first play: level)."""
    if offense is None:
        return None
    if before is None:
        return 0
    home, away = before.home_score, before.away_score
    if home is None or away is None:
        return None
    return home - away if offense == "home" else away - home


def entries(record: GameRecord) -> list[DownEntry]:
    """Every down of a game the record can tell, for the index, in order."""
    at = {p.seq: i for i, p in enumerate(record.plays)}
    out: list[DownEntry] = []
    for d in record.downs:
        if d.down is None or d.seq not in at:
            continue
        i = at[d.seq]
        play = record.plays[i]
        out.append(
            DownEntry(
                game=record.game.ref,
                seq=d.seq,
                qtr=play.qtr,
                clock=play.clock,
                offense=d.offense,
                margin=margin(record.plays[i - 1] if i else None, d.offense),
                kind=play.kind,
                text=play.text,
                yards=play.yards,
                down=d.down.model_copy(update={"players": []}),
            )
        )
    return out


def index(records: Iterable[GameRecord]) -> list[DownEntry]:
    """Every game's entries, games in the order given."""
    return [e for r in records for e in entries(r)]


def scores(record: GameRecord) -> GameScores:
    """How the game's score went: level at its first play's clock, then the score after
    each play that changed it, then the final score at the last play's clock (the
    whistle). A play without a clock takes the last one known; one without a score
    changes nothing."""
    points: list[ScorePoint] = []
    qtr, clock = 1, 900
    for p in record.plays:
        if p.qtr is not None and p.clock is not None:
            qtr, clock = p.qtr, p.clock
        if not points:
            points.append(ScorePoint(qtr=qtr, clock=clock, home=0, away=0))
        if p.home_score is None or p.away_score is None:
            continue
        last = points[-1]
        if (p.home_score, p.away_score) != (last.home, last.away):
            points.append(ScorePoint(qtr=qtr, clock=clock, home=p.home_score, away=p.away_score))
    if points and (points[-1].qtr, points[-1].clock) != (qtr, clock):
        points.append(points[-1].model_copy(update={"qtr": qtr, "clock": clock}))
    return GameScores(game=record.game, points=points)
