"""The web's fixture of real downs (web/src/plays/downs.json) matches the record."""

from fb.nfl.contract import WEB, downs, render


def test_the_web_fixture_is_current() -> None:
    assert WEB.exists(), "missing web/src/plays/downs.json: run `vp run gen:downs` from the root"
    assert WEB.read_text() == render(), "stale downs.json: run `vp run gen:downs` from the root"


def test_every_fixture_down_is_numbered_in_order_and_named_once() -> None:
    made = downs()
    assert [d.id for _, d in made] == [str(i) for i in range(1, len(made) + 1)]
    assert len({name for name, _ in made}) == len(made)
