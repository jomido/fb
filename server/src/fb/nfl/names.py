"""Fictional names, generated deterministically from real IDs. Pure.

The same id always proposes the same name. `taken` keeps fictional names
unique; `banned` holds real names (in memory only, never stored) so no
fictional name ever equals a real one. Names lean pastoral, to match the
game's world: given names are plain, surnames and places are compounds of
countryside words.
"""

import hashlib
import random

FIRST: tuple[str, ...] = (
    "Aaron", "Abe", "Alden", "Alec", "Alfie", "Amos", "Andy", "Archie", "Arlo", "Arthur",
    "Barney", "Bart", "Ben", "Bennett", "Bert", "Billy", "Bram", "Brody", "Bruce", "Calvin",
    "Carl", "Casey", "Cecil", "Charlie", "Clay", "Clem", "Cliff", "Cole", "Colin", "Conrad",
    "Curtis", "Dale", "Dan", "Darby", "Davey", "Dean", "Declan", "Dennis", "Dexter", "Dom",
    "Doug", "Drew", "Duncan", "Eamon", "Ed", "Eddie", "Eli", "Elliot", "Emmett", "Ernie",
    "Ezra", "Felix", "Finn", "Fletcher", "Floyd", "Frank", "Fred", "Gabe", "Garth", "Gene",
    "Gil", "Glen", "Gordon", "Grady", "Grant", "Gus", "Hal", "Hank", "Harvey", "Hayes",
    "Hector", "Henry", "Herb", "Hollis", "Homer", "Hugh", "Ian", "Ike", "Ira", "Isaac",
    "Jack", "Jake", "Jasper", "Jed", "Jem", "Jesse", "Joe", "Jonah", "Jude", "Jules",
    "Kit", "Lance", "Lars", "Lee", "Leon", "Lewis", "Linus", "Lloyd", "Lou", "Luke",
    "Lyle", "Mack", "Marcus", "Mason", "Milo", "Monty", "Murray", "Nat", "Ned", "Nico",
    "Noah", "Noel", "Ollie", "Oscar", "Otis", "Owen", "Percy", "Pete", "Quinn", "Ray",
    "Reggie", "Rex", "Rhys", "Rory", "Ross", "Roy", "Rufus", "Russ", "Sam", "Seth",
    "Silas", "Stan", "Teddy", "Theo", "Toby", "Tom", "Trey", "Tucker", "Vance", "Vic",
    "Wade", "Walt", "Wes", "Will", "Wyatt", "Zeke",
)  # fmt: skip

STEMS: tuple[str, ...] = (
    "ash", "barley", "birch", "bram", "brook", "burr", "clay", "cob", "copper", "corn",
    "dew", "elm", "fallow", "fen", "fern", "finch", "flax", "fox", "glen", "gold",
    "gorse", "hay", "hazel", "heath", "hedge", "holly", "kettle", "lark", "lea", "linden",
    "marsh", "meadow", "mill", "moss", "oak", "orchard", "pebble", "pike", "pine", "pond",
    "quill", "reed", "rook", "rush", "rye", "sedge", "shaw", "sorrel", "stone", "thatch",
    "thistle", "thorn", "wren", "willow", "wold", "yarrow",
)  # fmt: skip

SURNAME_ENDS: tuple[str, ...] = (
    "by", "cott", "dale", "field", "ford", "gate", "ham", "hill", "hurst", "ley",
    "low", "mere", "more", "ridge", "ton", "well", "wick", "wood", "worth", "brook",
    "combe", "croft", "den", "fold", "garth", "holt", "stead",
)  # fmt: skip

TOWN_ENDS: tuple[str, ...] = (
    "bury", "bridge", "ford", "haven", "minster", "mouth", "port", "stead", "ton", "wick",
    "field", "ham", "chester", "borough", "cross", "dale", "end", "green",
)  # fmt: skip

NICKNAMES: tuple[str, ...] = (
    "Herons", "Badgers", "Hares", "Otters", "Stags", "Rooks", "Owls", "Kestrels", "Foxes",
    "Harriers", "Millers", "Shepherds", "Drovers", "Wardens", "Thatchers", "Hedgehogs",
    "Toads", "Weasels", "Boars", "Oxen", "Hounds", "Larks", "Swifts", "Martins", "Plovers",
    "Curlews", "Thrushes", "Wolves", "Moles", "Smiths", "Coopers", "Tanners", "Reapers",
    "Gleaners", "Wrens", "Magpies", "Pikes", "Bucks", "Fellwalkers", "Ploughs",
    "Beekeepers", "Shires", "Mallards", "Woodcocks", "Stoats",
)  # fmt: skip

GROUNDS: tuple[str, ...] = ("Field", "Park", "Meadow", "Green", "Grounds", "Bowl", "Common")

# Fictional jersey numbers by position group (weekly-roster groups), as runs.
NUMBER_RUNS: dict[str, tuple[range, ...]] = {
    "QB": (range(1, 20),),
    "K": (range(1, 20),),
    "P": (range(1, 20),),
    "RB": (range(20, 50),),
    "FB": (range(30, 50),),
    "WR": (range(10, 20), range(80, 90)),
    "TE": (range(80, 90), range(40, 50)),
    "OL": (range(50, 80),),
    "DL": (range(90, 100), range(50, 80)),
    "LB": (range(40, 60), range(90, 100)),
    "DB": (range(20, 50),),
    "LS": (range(40, 60),),
}


def rng_for(*parts: str) -> random.Random:
    digest = hashlib.sha256("|".join(parts).encode()).digest()
    return random.Random(int.from_bytes(digest[:8], "big"))


def _surname(rng: random.Random) -> str:
    while True:
        stem, end = rng.choice(STEMS), rng.choice(SURNAME_ENDS)
        if not end.startswith(stem[-3:]) and stem != end:
            return (stem + end).capitalize()


def _unique(propose, taken: set[str], banned: frozenset[str] = frozenset()) -> str:
    """The first proposal (attempt 0, 1, ...) not taken or banned, casefolded for comparison."""
    for attempt in range(10_000):
        name = propose(attempt)
        key = name.casefold()
        if key not in taken and key not in banned:
            return name
    raise RuntimeError("name space exhausted")


def person_name(
    person_id: str, taken: set[str], banned: frozenset[str] = frozenset()
) -> tuple[str, str]:
    """(first, last) for a person, unique against `taken` and never in `banned`."""

    def propose(attempt: int) -> str:
        rng = rng_for("person", person_id, str(attempt))
        return f"{rng.choice(FIRST)} {_surname(rng)}"

    first, last = _unique(propose, taken, banned).split(" ", 1)
    return first, last


def town(rng: random.Random) -> str:
    stem, end = rng.choice(STEMS), rng.choice(TOWN_ENDS)
    return (stem + end).capitalize()


def team_identity(key: str, taken: set[str]) -> tuple[str, str, str]:
    """(city, nickname, abbr) for a franchise. `taken` holds used cities, nicknames and abbrs."""
    city = _unique(lambda a: town(rng_for("city", key, str(a))), taken)
    nickname = _unique(
        lambda a: rng_for("nick", key, str(a)).choice(NICKNAMES), taken | {city.casefold()}
    )
    letters = [c for c in city.upper() if c.isalpha()]
    abbr = _unique(
        lambda a: letters[0] + "".join(rng_for("abbr", key, str(a)).sample(letters[1:], 2)),
        taken | {city.casefold(), nickname.casefold()},
    )
    return city, nickname, abbr


def stadium_name(stadium_id: str, taken: set[str]) -> str:
    def propose(attempt: int) -> str:
        rng = rng_for("stadium", stadium_id, str(attempt))
        return f"{_surname(rng)} {rng.choice(GROUNDS)}"

    return _unique(propose, taken)


def jersey_number(person_id: str, position: str, taken: set[int]) -> int:
    """A number for the position group, not in `taken`; any free number if the runs are full."""
    rng = rng_for("number", person_id)
    runs = NUMBER_RUNS.get(position, (range(1, 100),))
    for pool in ([n for run in runs for n in run], list(range(0, 100))):
        free = [n for n in pool if n not in taken]
        if free:
            return rng.choice(free)
    raise RuntimeError("no free jersey numbers")
