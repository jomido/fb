"""Runtime settings, read from the environment (FB_*). Data only."""

from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

# server/: src/fb/config.py is three levels down. The default database lives
# here whatever the working directory, so `fb` behaves the same from anywhere
# (it is installed editable, so this is the checkout, not site-packages).
SERVER_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="FB_")

    database_url: str = f"sqlite:///{SERVER_DIR / 'fb.db'}"
    # The lab's library (`fb library`): its own database and the files the lab reads.
    # Outside the repo; web/vite.config.ts reads the same FB_LIBRARY and default.
    library: Path = Path.home() / ".local" / "share" / "fb" / "library"
