"""The completed calls the web draws (`web/src/plays/contract.test.ts`) match completion."""

from pathlib import Path

from fb.nfl.contract import partials, render

COMMITTED = Path(__file__).resolve().parents[3] / "web" / "src" / "plays" / "completed.json"
GEN = "run `vp run gen:plays` from the root"


def test_the_completed_calls_are_current() -> None:
    assert COMMITTED.exists(), f"missing web/src/plays/completed.json: {GEN}"
    assert COMMITTED.read_text() == render(), f"stale web/src/plays/completed.json: {GEN}"


def test_the_partials_hold_no_real_people() -> None:
    for p in partials():
        people = {x.person for x in p.players} | {w for b in p.beats for w in b.who}
        assert all(w.startswith("p") and w[1:].isdigit() for w in people), p.id
        assert not p.id.isdigit(), p.id
