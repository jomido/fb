"""The stored source: numbers, codes and ids only; descriptions leave flags behind."""

from fb.nfl.capture import clean_row, digest, source_rows
from tests.nfl.fixtures import GAME, REAL_NAMES, pbp_rows


def test_names_and_text_never_survive() -> None:
    rows = source_rows(pbp_rows(), GAME)
    text = str(rows).casefold()
    for leak in (*REAL_NAMES, "Realname", "right tackle", "Z.Realname"):
        assert leak.casefold() not in text, leak
    assert all("desc" not in r and "rusher_player_name" not in r for r in rows)


def test_codes_ids_and_numbers_are_kept() -> None:
    row = clean_row({
        "game_id": GAME, "play_id": 63.0, "posteam": "OAK", "timeout_team": "CHI",
        "rusher_player_id": "00-0000001", "yards_gained": 3.0, "time": "14:56",
        "epa": float("nan"), "weather": "Sunny, Temp: 55", "passer_player_id": None,
    })  # fmt: skip
    assert row == {
        "game_id": GAME, "play_id": 63.0, "posteam": "OAK", "timeout_team": "CHI",
        "rusher_player_id": "00-0000001", "yards_gained": 3.0, "time": "14:56",
    }  # fmt: skip


def test_description_keywords_become_flags() -> None:
    assert clean_row({"desc": "Player injured on the play"})["fb_injury"] == 1
    assert clean_row({"desc": "Game suspended for lightning"})["fb_suspended"] == 1
    assert clean_row({"desc": "Play resumed at 1:50"})["fb_resumed"] == 1
    assert clean_row({"desc": "Unsuspended thoughts, resumedly"}) == {}


def test_source_is_one_game_in_play_order_with_a_stable_digest() -> None:
    rows = pbp_rows()
    mixed = [*reversed(rows), *pbp_rows("2019_06_X_Y")]
    clean = source_rows(mixed, GAME)
    assert [r["play_id"] for r in clean] == sorted(r["play_id"] for r in rows)
    assert digest(clean) == digest(source_rows(rows, GAME))
    clean[0]["yards_gained"] = 99
    assert digest(clean) != digest(source_rows(rows, GAME))
