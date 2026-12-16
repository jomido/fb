"""A seeded sample of a season's completed downs, for the web's sweep
(`web/scripts/sweep.ts`), which draws each with the real choreographer and
counts the rules it breaks. Pure: `fb sample` reads the season and writes.

Each line is one down as the client would get it: the completed call and its
length, with completion's notes (the facts it could not meet exactly).
Nothing in it names a real game or person: the call has slots and no player
refs, and its id is the game's place in the sample and the play's id
(`g3:1234`), never the game id.
"""

import json
import random
from collections.abc import Iterable, Mapping, Sequence

from fb.nfl.plan import Planned


def pick(game_ids: Iterable[str], n: int, seed: int) -> list[str]:
    """`n` of the games (all, if fewer), the same for the same seed, in the sample's order."""
    ids = sorted(game_ids)
    return random.Random(seed).sample(ids, min(n, len(ids)))


def lines(index: int, plans: Mapping[int, Planned]) -> list[str]:
    """The sample's lines for its `index`th game: each drawn down, in play order."""
    out = []
    for play, planned in sorted(plans.items()):
        call = planned.done.call.model_copy(update={"id": f"g{index}:{play}"})
        item = {
            "call": call.model_dump(mode="json"),
            "length": planned.length,
            "notes": planned.done.notes,
        }
        out.append(json.dumps(item, sort_keys=True, separators=(",", ":")))
    return out


def joined(games: Sequence[list[str]]) -> str:
    """The file: a down a line."""
    return "".join(f"{line}\n" for g in games for line in g)
