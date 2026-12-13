"""Write the OpenAPI document: `python -m fb.openapi <path>`. The frontend generates from it."""

import json
import sys
from pathlib import Path

from fb.app import create_app
from fb.config import Settings


def render() -> str:
    doc = create_app(Settings(database_url="sqlite://")).openapi()
    return json.dumps(doc, indent=2, sort_keys=True) + "\n"


if __name__ == "__main__":
    Path(sys.argv[1]).write_text(render())
