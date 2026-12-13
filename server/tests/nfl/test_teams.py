"""Hand-picked team names: the checks, the file, and applying them."""

from sqlalchemy import Engine
from sqlmodel import Session

from fb.nfl import ingest
from fb.nfl.models import Franchise
from fb.nfl.teams import TeamChoice, banned_words, clean, dump, parse, problems

REAL = banned_words([("Chicago", "Bears", "CHI"), ("Oakland", "Raiders", "OAK")])


def pick(city: str = "Thrushford", nickname: str = "Thrushes", abbr: str = "THR") -> TeamChoice:
    return TeamChoice(city=city, nickname=nickname, abbr=abbr)


def test_a_fictional_choice_passes() -> None:
    assert problems("CHI", pick(), {}, REAL) == []


def test_any_city_will_do_but_real_nicknames_and_codes_are_refused() -> None:
    assert problems("CHI", pick(city="Chicago"), {}, REAL) == []
    assert problems("BUF", pick(city="Oakland"), {"LV": pick("Oakland", "Owls", "OWL")}, REAL) == []
    assert problems("CHI", pick(nickname="Raiders"), {}, REAL) == [
        "'Raiders' is a real NFL nickname"
    ]
    assert problems("CHI", pick(abbr="OAK"), {}, REAL) == ["'OAK' is a real team code"]


def test_nicknames_and_abbreviations_are_unique_cities_may_repeat() -> None:
    others = {"CHI": pick(), "LV": pick(city="Thrushford", nickname="Drovers", abbr="DRV")}
    assert problems("CHI", pick(), others, REAL) == []  # itself does not count
    assert problems("NYG", pick(nickname="Larks", abbr="LRK"), others, REAL) == []
    assert problems("NYG", pick(nickname="drovers", abbr="DRV"), others, REAL) == [
        "the Thrushford Drovers already use 'Drovers'",
        "the Thrushford Drovers already use 'DRV'",
    ]


def test_shape_checks_and_cleaning() -> None:
    assert problems("CHI", pick(city="", abbr="T1"), {}, REAL) == [
        "the city is empty",
        "the abbreviation 'T1' must be 2-4 letters",
    ]
    assert clean(pick(city="  Port   Ellis ", abbr=" pel ")) == pick(city="Port Ellis", abbr="PEL")


def test_the_file_round_trips_in_franchise_order_and_ignores_strangers() -> None:
    choices = {"LV": pick(nickname="Drovers", abbr="DRV"), "CHI": pick()}
    text = dump(choices)
    assert text.index('"CHI"') < text.index('"LV"')
    assert parse(text) == choices
    assert parse('{"XX": {"city": "a", "nickname": "b", "abbr": "CC"}}') == {}
    assert parse("") == {}


def test_apply_marks_them_curated_and_regeneration_keeps_them(engine: Engine) -> None:
    with Session(engine) as s:
        assert ingest.apply_teams(s, {"CHI": pick()}) == 1
        assert ingest.apply_teams(s, {"CHI": pick()}) == 0  # nothing new
        ingest.ensure_franchises(s)
        s.commit()
        chi = s.get(Franchise, "CHI")
        assert chi is not None and (chi.city, chi.nickname, chi.abbr, chi.curated) == (
            "Thrushford", "Thrushes", "THR", True,
        )  # fmt: skip
