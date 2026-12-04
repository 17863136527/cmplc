import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.ext.asyncio import AsyncSession

from api.v1.catalog import router as catalog_router
from core.config import settings
from core.database import engine
from core.migrations import run_migrations
from services.seed import seed_certificate_types, seed_platforms
from services.storage import storage

logger = logging.getLogger("uvicorn.error")


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Running database migrations...")
    import asyncio

    await asyncio.to_thread(run_migrations)
    async with AsyncSession(engine, expire_on_commit=False) as session:
        await seed_certificate_types(session)
        await seed_platforms(session)
        await session.commit()
    storage.ensure_ready()
    yield
    await engine.dispose()


app = FastAPI(title=settings.APP_NAME, debug=settings.DEBUG, lifespan=lifespan, version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[item.strip() for item in settings.CORS_ORIGINS.split(",") if item.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition", "X-Cmplc-Report"],
)
app.include_router(catalog_router, prefix=settings.API_V1_PREFIX)


@app.get("/health")
async def health():
    return {"status": "ok"}
