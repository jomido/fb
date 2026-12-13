"""CLAUDE.md files are read into every agent session (the root always, the
others when working in their folder). Keep them small: when one passes its
cap, move detail to the area's own CLAUDE.md, a docstring or docs/, or prune.
Don't raise the cap."""

from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
CAPS = {
    "CLAUDE.md": 4500,
    "web/CLAUDE.md": 3500,
    "server/CLAUDE.md": 2500,
    "server/src/fb/nfl/CLAUDE.md": 5000,
}


@pytest.mark.parametrize(("path", "cap"), CAPS.items())
def test_claude_md_stays_small(path: str, cap: int) -> None:
    size = len((ROOT / path).read_text())
    assert size <= cap, f"{path} is {size} characters, over {cap}: move or prune, see its header"


def test_every_claude_md_is_capped() -> None:
    found = {
        str(p.relative_to(ROOT))
        for p in ROOT.rglob("CLAUDE.md")
        if "node_modules" not in p.parts and ".venv" not in p.parts
    }
    assert found == set(CAPS), "a new CLAUDE.md needs a cap in test_docs.py"
