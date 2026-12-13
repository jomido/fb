"""Which catalog games are worth replaying. Pure: the criteria propose, a person approves.

Scored from the catalog alone (schedule, result, betting line), so every game
since 1999 can be ranked before any play is imported.
"""

from dataclasses import dataclass

from fb.nfl.models import CatalogGame

PLAYOFF_TYPES = {"WC", "DIV", "CON", "SB"}


@dataclass(frozen=True)
class Reason:
    tag: str
    points: int


@dataclass(frozen=True)
class Candidate:
    game: CatalogGame
    reasons: tuple[Reason, ...]

    @property
    def score(self) -> int:
        return sum(r.points for r in self.reasons)


def reasons(g: CatalogGame) -> tuple[Reason, ...]:
    """Why a finished game might be worth watching; empty if unplayed."""
    if g.home_score is None or g.away_score is None:
        return ()
    margin = abs(g.home_score - g.away_score)
    total = g.home_score + g.away_score
    out: list[Reason] = []
    if margin <= 3:
        out.append(Reason("last-score finish", 3))
    elif margin <= 8:
        out.append(Reason("one-score game", 1))
    if g.overtime:
        out.append(Reason("overtime", 3))
    if g.game_type == "SB":
        out.append(Reason("championship", 4))
    elif g.game_type in PLAYOFF_TYPES:
        out.append(Reason("playoff", 2))
    if g.spread_line is not None and g.home_score != g.away_score:
        home_won = g.home_score > g.away_score
        favourite_home = g.spread_line > 0
        if abs(g.spread_line) >= 7 and home_won != favourite_home:
            out.append(Reason("big upset", 3))
        elif abs(g.spread_line) >= 3 and home_won != favourite_home:
            out.append(Reason("upset", 1))
    if total >= 60:
        out.append(Reason("shootout", 1))
    if g.div_game:
        out.append(Reason("rivalry", 1))
    return tuple(out)


def candidates(games: list[CatalogGame], limit: int = 20, min_score: int = 3) -> list[Candidate]:
    """Unselected finished games ranked by score, then most recent first."""
    ranked = [
        Candidate(g, rs)
        for g in games
        if not g.selected and (rs := reasons(g)) and sum(r.points for r in rs) >= min_score
    ]
    ranked.sort(key=lambda c: c.game.gameday, reverse=True)  # stable: dates order ties
    ranked.sort(key=lambda c: c.score, reverse=True)
    return ranked[:limit]
