"""Runtime settings, read from the environment (FB_*). Data only."""

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="FB_")

    database_url: str = "sqlite:///./fb.db"
