"""ASGI entry point: `uvicorn fb.main:app`."""

from fb.app import create_app
from fb.config import Settings

app = create_app(Settings())
