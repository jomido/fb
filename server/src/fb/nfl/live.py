"""A selected game as clients will see it. Pure: DB rows in, wire shapes out."""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime

from fb.nfl.models import (
    CatalogGame,
    Franchise,
    Person,
    Play,
    PlayParticipant,
    RosterEntry,
    Stadium,
)
from fb.nfl.text import describe
from fb.nfl.wire import GameOut, PlayerOut, PlayerRole, PlayOut, Side, Stage, TeamOut


@dataclass(frozen=True)
class GameView:
    game: GameOut
    roster: list[PlayerOut]
    plays: list[PlayOut]
    wallclocks: list[datetime | None]


def stage_of(game_type: str) -> Stage:
    if game_type == "SB":
        return "championship"
    return "regular" if game_type == "REG" else "playoff"


def team_out(f: Franchise) -> TeamOut:
    return TeamOut(city=f.city, nickname=f.nickname, abbr=f.abbr)


def game_out(
    game: CatalogGame, franchises: Mapping[str, Franchise], stadium: Stadium | None
) -> GameOut:
    if game.ref is None:
        raise ValueError(f"{game.game_id} has no public ref: it is not selected")
    return GameOut(
        ref=game.ref,
        season=game.season,
        week=game.week,
        stage=stage_of(game.game_type),
        home=team_out(franchises[game.home]),
        away=team_out(franchises[game.away]),
        stadium=stadium.name if stadium else None,
    )


def yardline_text(yardline_100: int | None, posteam: str | None, defteam: str | None,
                  abbrs: Mapping[str, str]) -> str | None:  # fmt: skip
    """'DRV 25' style: the half of the field the ball is in, by fictional abbreviation."""
    if yardline_100 is None or posteam is None:
        return None
    if yardline_100 == 50:
        return "midfield"
    if yardline_100 > 50:
        return f"{abbrs.get(posteam, '?')} {100 - yardline_100}"
    return f"{abbrs.get(defteam or '', '?')} {yardline_100}"


def running_scores(
    scores: Sequence[tuple[int | None, int | None]],
) -> tuple[list[int | None], list[int | None]]:
    """Scores as running maxima. nflverse stamps some rows after a score
    (timeouts, mostly) with the score before it; a score never goes down."""
    home: list[int | None] = []
    away: list[int | None] = []
    best_home: int | None = None
    best_away: int | None = None
    for h, a in scores:
        if h is not None:
            best_home = h if best_home is None else max(best_home, h)
        if a is not None:
            best_away = a if best_away is None else max(best_away, a)
        home.append(None if h is None else best_home)
        away.append(None if a is None else best_away)
    return home, away


def build_view(
    game: CatalogGame,
    plays: Sequence[Play],
    parts: Sequence[PlayParticipant],
    people: Mapping[str, Person],
    roster: Sequence[RosterEntry],
    franchises: Mapping[str, Franchise],
    stadium: Stadium | None,
) -> GameView:
    def side(key: str | None) -> Side | None:
        return "home" if key == game.home else "away" if key == game.away else None

    entries = {r.person_id: r for r in roster if r.season == game.season and side(r.franchise)}
    player_ids = sorted({p.person_id for p in parts} | set(entries))
    refs = {pid: f"p{i + 1}" for i, pid in enumerate(player_ids)}

    def short(p: Person) -> str:
        return f"{p.first[0]}. {p.last}"

    roster_out = [
        PlayerOut(
            ref=refs[pid],
            side=side(entries[pid].franchise) if pid in entries else None,
            name=f"{people[pid].first} {people[pid].last}",
            short=short(people[pid]),
            number=entries[pid].number if pid in entries else None,
            position=entries[pid].position if pid in entries else None,
        )
        for pid in player_ids
        if pid in people
    ]

    by_play: dict[int, list[PlayParticipant]] = {}
    for part in parts:
        by_play.setdefault(part.play_id, []).append(part)
    nick = {k: f.nickname for k, f in franchises.items()}
    abbrs = {k: f.abbr for k, f in franchises.items()}

    plays_out: list[PlayOut] = []
    home_score, away_score = running_scores(
        [(p.home_score, p.away_score) for p in sorted(plays, key=lambda p: p.seq)]
    )
    for i, play in enumerate(sorted(plays, key=lambda p: p.seq)):
        mine = [p for p in by_play.get(play.play_id, []) if p.person_id in people]
        who = {p.role: short(people[p.person_id]) for p in mine}
        plays_out.append(
            PlayOut(
                seq=play.seq,
                qtr=play.qtr,
                clock=play.clock,
                down=play.down,
                distance=play.ydstogo,
                yardline=yardline_text(play.yardline_100, play.posteam, play.defteam, abbrs),
                possession=side(play.posteam),
                kind=(play.play_type_nfl or play.play_type or "play").lower(),
                text=describe(play, who, nick),
                yards=play.yards_gained,
                scoring=play.touchdown
                or play.safety
                or play.field_goal_result == "made"
                or play.extra_point_result == "good"
                or play.two_point_conv_result == "success",
                home_score=home_score[i],
                away_score=away_score[i],
                home_wp=play.home_wp,
                players=[PlayerRole(ref=refs[p.person_id], role=p.role) for p in mine],
            )
        )
    return GameView(
        game=game_out(game, franchises, stadium),
        roster=roster_out,
        plays=plays_out,
        wallclocks=[p.wallclock for p in sorted(plays, key=lambda p: p.seq)],
    )
