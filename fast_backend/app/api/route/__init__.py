from fastapi import APIRouter

from app.api.route import geo, rivers, scenarios

app_router = APIRouter()

app_router.include_router(
    rivers.router,
    prefix="/rivers",
    tags=["Rivers (River_india Shapefile)"],
)
app_router.include_router(
    scenarios.router,
    prefix="/scenarios",
    tags=["River Scenarios & Simulation"],
)
app_router.include_router(
    geo.router,
    prefix="/geo",
    tags=["GeoServer WMS & Rasters"],
)
