import pytest

from fb.nfl.franchises import FRANCHISES, franchise_of


def test_thirty_two_franchises() -> None:
    assert len(FRANCHISES) == len(set(FRANCHISES)) == 32


@pytest.mark.parametrize(
    ("code", "key"), [("OAK", "LV"), ("SD", "LAC"), ("STL", "LA"), ("LAR", "LA"), ("KC", "KC")]
)
def test_relocations_follow_the_franchise(code: str, key: str) -> None:
    assert franchise_of(code) == key


def test_unknown_code_raises() -> None:
    with pytest.raises(ValueError, match="unknown team code"):
        franchise_of("XYZ")
