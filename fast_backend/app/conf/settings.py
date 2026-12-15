from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL

BASE_DIR = Path(__file__).resolve().parents[2]  # fast_backend/


def get_db_url(drivername: str, cfg: "Settings") -> str:
    return URL.create(
        drivername=drivername,
        username=cfg.POSTGRES_USER,
        password=cfg.POSTGRES_PASSWORD,
        host=cfg.POSTGRES_HOST,
        port=cfg.POSTGRES_PORT,
        database=cfg.POSTGRES_DB,
    ).render_as_string(hide_password=False)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BASE_DIR / ".env", extra="ignore")

    APP_TITLE: str = "River Lab 3D API"
    APP_VERSION: str = "1.0.0"
    API_PORT: int = 8001
    ENABLE_API_DOCS: bool = True

    # PostgreSQL / PostGIS
    POSTGRES_DB: str = "riverlab"
    POSTGRES_USER: str = "riverlab"
    POSTGRES_PASSWORD: str = "riverlab"
    POSTGRES_HOST: str = "localhost"
    POSTGRES_PORT: int = 5435

    # GeoServer
    GEOSERVER_URL: str | None = None
    GEOSERVER_USERNAME: str = "admin"
    GEOSERVER_PASSWORD: str = "geoserver"
    GEOSERVER_WORKSPACE: str = "riverlab"
    GEOSERVER_DATASTORE: str = "riverlab_postgis"
    GEOSERVER_RASTER_WORKSPACE: str = "riverlab_raster"

    # CORS
    CORS_ORIGINS: list[str] = ["*"]

    # Media & shapefile paths
    MEDIA_DIR: Path = BASE_DIR / "media"

    @property
    def RIVER_SHP_PATH(self) -> Path:
        return self.MEDIA_DIR / "River_india" / "River.shp"

    @property
    def BOUNDARY_SHP_PATH(self) -> Path:
        return self.MEDIA_DIR / "Boundary" / "Boundary.shp"

    @property
    def VILLAGES_SHP_PATH(self) -> Path:
        return self.MEDIA_DIR / "Villages" / "Villages.shp"

    @property
    def UP_CADASTRAL_GPKG_PATH(self) -> Path:
        return self.MEDIA_DIR / "UttarPradesh_Cadastrals.gpkg"

    @property
    def RASTERS_DIR(self) -> Path:
        return self.MEDIA_DIR / "rasters"

    @property
    def DATABASE_URL(self) -> str:
        return get_db_url("postgresql+asyncpg", self)

    @property
    def DATABASE_SYNC_URL(self) -> str:
        return get_db_url("postgresql+psycopg2", self)


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
