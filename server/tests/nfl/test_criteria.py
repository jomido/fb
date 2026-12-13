from fb.nfl.criteria import candidates, reasons
from fb.nfl.transform import catalog_game
from tests.nfl.fixtures import schedule_row

CLOSE = {"home_score": 21, "away_score": 24}


def tags(**over: object) -> set[str]:
    return {r.tag for r in reasons(catalog_game(schedule_row(**(CLOSE | over))))}


def test_close_upset() -> None:
    # Home favoured by 5.5, away won by 3.
    assert tags() == {"last-score finish", "upset"}


def test_big_upset_overtime_playoff_shootout_rivalry() -> None:
    t = tags(spread_line=9.0, overtime=1, game_type="DIV", home_score=34, away_score=37, div_game=1)
    assert t == {"last-score finish", "overtime", "playoff", "big upset", "shootout", "rivalry"}


def test_unplayed_has_no_reasons() -> None:
    assert tags(home_score=None, away_score=None) == set()


def test_candidates_rank_and_skip_selected() -> None:
    dull = catalog_game(schedule_row(game_id="a", home_score=40, away_score=3, spread_line=10.0))
    good = catalog_game(schedule_row(game_id="b", **CLOSE))
    great = catalog_game(schedule_row(game_id="c", game_type="SB", overtime=1, **CLOSE))
    chosen = catalog_game(schedule_row(game_id="d", game_type="SB", overtime=1, **CLOSE))
    chosen.selected = True
    assert [c.game.game_id for c in candidates([dull, good, great, chosen])] == ["c", "b"]
