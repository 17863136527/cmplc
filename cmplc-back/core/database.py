from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import declarative_base

from core.config import settings


def _build_engine_kwargs() -> dict:
    base_kwargs = {"echo": False, "pool_pre_ping": True}
    if settings.DATABASE_URL.startswith("sqlite"):
        return base_kwargs
    return {**base_kwargs, "pool_size": 10, "max_overflow": 20}


engine = create_async_engine(settings.DATABASE_URL, **_build_engine_kwargs())

if settings.DATABASE_URL.startswith("sqlite"):

    @event.listens_for(engine.sync_engine, "connect")
    def _enable_sqlite_foreign_keys(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


AsyncSessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False, autoflush=False)
Base = declarative_base()


async def get_db():
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
