"""Wire shapes for a selected game's identity. Pure."""

from collections.abc import Mapping

from fb.nfl.models import CatalogGame, Franchise, Stadium
from fb.nfl.wire import GameOut, Stage, TeamOut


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
