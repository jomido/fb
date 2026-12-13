"""Hand-picked team identities: the mapping file and its checks. Pure.

The file (curated/teams.json) maps a franchise key to its fictional city,
nickname and abbreviation. Any city will do, real NFL ones included (Jon,
2026-12-13); the checks refuse a real NFL nickname or team code, so no real
team's identity reaches the database. `fb teams name` writes it; `fb teams apply` loads it.
"""

import json
import re
from collections.abc import Iterable, Mapping

from pydantic import BaseModel

from fb.nfl.franchises import FRANCHISES

ABBR = re.compile(r"^[A-Z]{2,4}$")


class TeamChoice(BaseModel):
    city: str
    nickname: str
    abbr: str


Choices = dict[str, TeamChoice]


def parse(text: str) -> Choices:
    raw = json.loads(text) if text.strip() else {}
    return {k: TeamChoice.model_validate(v) for k, v in raw.items() if k in FRANCHISES}


def dump(choices: Mapping[str, TeamChoice]) -> str:
    ordered = {k: choices[k].model_dump() for k in FRANCHISES if k in choices}
    return json.dumps(ordered, indent=2) + "\n"


def clean(choice: TeamChoice) -> TeamChoice:
    return TeamChoice(
        city=" ".join(choice.city.split()),
        nickname=" ".join(choice.nickname.split()),
        abbr=choice.abbr.strip().upper(),
    )


def banned_words(real: Iterable[tuple[str, str, str]]) -> frozenset[str]:
    """Every real nickname and code, casefolded, from (city, nickname, code):
    what a choice may not be. Cities are free."""
    return frozenset(w.casefold() for _, nick, code in real for w in (nick, code) if w)


def problems(
    key: str,
    choice: TeamChoice,
    others: Mapping[str, TeamChoice],
    banned: frozenset[str],
) -> list[str]:
    """Why a choice can't stand, or nothing. `others` are the other franchises'
    current identities (chosen or generated): nicknames and abbreviations must
    be unique; a city may be shared (two clubs, one city), real or not."""
    out: list[str] = []
    if not choice.city:
        out.append("the city is empty")
    if not choice.nickname:
        out.append("the nickname is empty")
    elif choice.nickname.casefold() in banned:
        out.append(f"{choice.nickname!r} is a real NFL nickname")
    if not ABBR.match(choice.abbr):
        out.append(f"the abbreviation {choice.abbr!r} must be 2-4 letters")
    elif choice.abbr.casefold() in banned:
        out.append(f"{choice.abbr!r} is a real team code")
    for other_key, other in others.items():
        if other_key == key:
            continue
        if choice.nickname and other.nickname.casefold() == choice.nickname.casefold():
            out.append(f"the {other.city} {other.nickname} already use {other.nickname!r}")
        if choice.abbr and other.abbr.casefold() == choice.abbr.casefold():
            out.append(f"the {other.city} {other.nickname} already use {other.abbr!r}")
    return out
