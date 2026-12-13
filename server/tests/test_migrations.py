"""Migrations build the schema, and the models have no changes left unmigrated."""

from pathlib import Path

from alembic import command
from alembic.config import Config

SERVER = Path(__file__).resolve().parent.parent


def alembic_config(url: str) -> Config:
    cfg = Config(str(SERVER / "alembic.ini"))
    cfg.set_main_option("script_location", str(SERVER / "migrations"))
    cfg.set_main_option("sqlalchemy.url", url)
    cfg.attributes["configure_logger"] = False
    return cfg


def test_upgrade_downgrade_and_no_drift(tmp_path: Path) -> None:
    cfg = alembic_config(f"sqlite:///{tmp_path / 'm.db'}")
    command.upgrade(cfg, "head")
    command.check(cfg)  # raises if autogenerate would emit anything: run `vp run migration "<msg>"`
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
