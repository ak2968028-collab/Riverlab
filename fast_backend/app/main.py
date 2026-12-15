"""FastAPI application entrypoint for River Lab 3D."""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.route import app_router
from app.conf.logging import logger
from app.conf.settings import settings
from app.database.config.session import engine
from app.database.models import Base


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Starting River Lab 3D API...")
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        logger.info("Database schema verified.")
    except Exception as exc:
        logger.warning("Database initialization skipped/unavailable (%s); shapefile endpoints remain active.", exc)
    yield
    logger.info("Shutting down River Lab 3D API...")
    await engine.dispose()


app = FastAPI(
    title=settings.APP_TITLE,
    description="Indian River Network (River_india/River.shp) & 3D Scenario Simulation Backend",
    version=settings.APP_VERSION,
    lifespan=lifespan,
    docs_url="/docs" if settings.ENABLE_API_DOCS else None,
    redoc_url="/redoc" if settings.ENABLE_API_DOCS else None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health", tags=["Health"])
async def health():
    return {"status": "ok"}


app.include_router(app_router, prefix="/api")
