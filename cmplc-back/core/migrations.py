from pathlib import Path

from alembic import command
from alembic.config import Config

from core.config import settings

_ALEMBIC_INI = Path(__file__).resolve().parent.parent / "alembic.ini"


def get_sync_database_url() -> str:
    url = settings.DATABASE_URL
    if url.startswith("sqlite+aiosqlite"):
        return url.replace("sqlite+aiosqlite", "sqlite", 1)
    if url.startswith("mysql+aiomysql"):
        return url.replace("mysql+aiomysql", "mysql+pymysql", 1)
    return url


def get_alembic_config() -> Config:
    config = Config(str(_ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", get_sync_database_url())
    config.attributes["skip_file_config"] = True
    return config


def run_migrations() -> None:
    command.upgrade(get_alembic_config(), "head")
