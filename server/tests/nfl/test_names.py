from fb.nfl.franchises import FRANCHISES
from fb.nfl.names import (
    NICKNAMES,
    NUMBER_RUNS,
    jersey_number,
    person_name,
    stadium_name,
    team_identity,
)

REAL_NICKNAMES = {
    "cardinals", "falcons", "ravens", "bills", "panthers", "bears", "bengals", "browns", "cowboys",
    "broncos", "lions", "packers", "texans", "colts", "jaguars", "chiefs", "rams", "chargers",
    "raiders", "dolphins", "vikings", "patriots", "saints", "giants", "jets", "eagles", "steelers",
    "seahawks", "49ers", "buccaneers", "titans", "commanders", "redskins", "football team",
    "oilers",
}  # fmt: skip


def test_person_names_are_deterministic() -> None:
    assert person_name("00-1", set()) == person_name("00-1", set())
    assert person_name("00-1", set()) != person_name("00-2", set())


def test_person_names_avoid_taken_and_banned() -> None:
    first = " ".join(person_name("00-1", set())).casefold()
    assert " ".join(person_name("00-1", {first})).casefold() != first
    assert " ".join(person_name("00-1", set(), frozenset({first}))).casefold() != first


def test_no_real_nickname_is_offered() -> None:
    assert not {n.casefold() for n in NICKNAMES} & REAL_NICKNAMES
    assert not any(real in n.casefold().split() for n in NICKNAMES for real in REAL_NICKNAMES)


def test_team_identities_are_unique_across_the_league() -> None:
    taken: set[str] = set()
    seen = []
    for key in FRANCHISES:
        city, nick, abbr = team_identity(key, taken)
        taken |= {city.casefold(), nick.casefold(), abbr.casefold()}
        seen.append((city, nick, abbr))
        assert len(abbr) == 3 and abbr.isupper()
    for i in range(3):
        assert len({s[i] for s in seen}) == 32


def test_stadium_names_unique() -> None:
    a = stadium_name("LON00", set())
    assert stadium_name("LON00", {a.casefold()}) != a


def test_jersey_numbers_follow_position_and_stay_unique() -> None:
    taken: set[int] = set()
    for i in range(10):
        n = jersey_number(f"p{i}", "QB", taken)
        assert n in NUMBER_RUNS["QB"][0] and n not in taken
        taken.add(n)
    full = set(range(1, 20))
    assert jersey_number("x", "QB", full) not in full  # falls back to any free number
