"""The contract with the choreographer: `python -m fb.nfl.contract <path>`.

`contract.json` holds real partial calls, one of each shape completion has met (every
beat sequence in each participation era, and every case that once broke the drawing),
with people renamed `p1..` and play ids replaced by a description. `render()` completes
each with a fixed seed and no team's tendencies (the era fallback); the web test
`web/src/plays/contract.test.ts` draws every one through the real choreographer, so a
change on either side that breaks the other fails a test. The committed copy is
checked by `tests/nfl/test_contract.py`: regenerate with `vp run gen:plays`.
"""

import json
import sys
from pathlib import Path

from pydantic import TypeAdapter

from fb.nfl.call import PartialCall
from fb.nfl.complete import Styles, complete, length

PARTIALS = Path(__file__).with_name("contract.json")


def partials() -> list[PartialCall]:
    return TypeAdapter(list[PartialCall]).validate_json(PARTIALS.read_text())


def render() -> str:
    lines = []
    for p in partials():
        done = complete(p, Styles(), f"contract:{p.id}")
        item = {
            "call": done.call.model_dump(mode="json"),
            "length": length(done.call),
            "notes": done.notes,
        }
        lines.append(json.dumps(item, sort_keys=True, separators=(",", ":")))
    return "[\n" + ",\n".join(lines) + "\n]\n"  # a call a line, for readable diffs


if __name__ == "__main__":
    Path(sys.argv[1]).write_text(render())
