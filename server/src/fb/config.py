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
    dev: bool = False  # the lab's dev-only routes (lab_api.py)
    lab_sample: Path | None = None  # an `fb sample` file whose downs the lab can draw
