"""Real partial calls, one of each shape: `contract.json`, a fixture.

`contract.json` holds real partial calls, one of each shape completion has met (every
beat sequence in each participation era, and every case that once broke the drawing),
with people renamed `p1..` and play ids replaced by a description.
"""

from pathlib import Path

from pydantic import TypeAdapter

from fb.nfl.call import PartialCall

PARTIALS = Path(__file__).with_name("contract.json")


def partials() -> list[PartialCall]:
    return TypeAdapter(list[PartialCall]).validate_json(PARTIALS.read_text())
