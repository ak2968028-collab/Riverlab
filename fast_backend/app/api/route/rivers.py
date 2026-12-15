from fastapi import APIRouter, HTTPException, Query
from fastapi.concurrency import run_in_threadpool

from app.api.schema.river_schema import (
    BasinItem,
    PublishRasterResponse,
    RasterGridRequest,
    RasterGridResponse,
    RiverSceneResponse,
    RiverSearchResponse,
    RiverSummary,
)
from app.api.services import geoserver_svc, river_svc

router = APIRouter()


@router.get("/basins", response_model=list[BasinItem])
async def get_basins():
    return await run_in_threadpool(river_svc.list_basins)


@router.get("/featured", response_model=list[RiverSummary])
async def get_featured():
    return await run_in_threadpool(river_svc.featured_rivers)


@router.get("/search", response_model=RiverSearchResponse)
async def search_rivers(
    basin: str = Query("", description="Filter by basin name (ba_name)"),
    sub_basin: str = Query("", description="Filter by sub-basin name"),
    q: str = Query("", description="Search by river name or River_Code"),
    limit: int = Query(80, ge=1, le=300),
):
    return await run_in_threadpool(river_svc.search_rivers, basin, sub_basin, q, limit)


@router.get("/{river_code}/scene", response_model=RiverSceneResponse)
async def get_river_scene(river_code: int):
    try:
        return await run_in_threadpool(river_svc.get_river_scene, river_code)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/{river_code}/raster-grid", response_model=RasterGridResponse)
async def get_river_raster_grid(river_code: int, payload: RasterGridRequest):
    """Generates a spatial raster matrix around the river corridor for live Satellite Map overlay."""
    try:
        return await run_in_threadpool(
            geoserver_svc.compute_river_raster,
            river_code,
            payload.pressures,
            payload.restoration,
            payload.mode,
            payload.rows,
            payload.cols,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/{river_code}/publish-raster", response_model=PublishRasterResponse)
async def publish_river_raster(river_code: int, payload: RasterGridRequest):
    """Writes a GeoTIFF for the current river scenario and publishes it to GeoServer."""
    try:
        return await run_in_threadpool(
            geoserver_svc.publish_scenario_raster,
            river_code,
            payload.pressures,
            payload.restoration,
            payload.mode,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except geoserver_svc.GeoServerError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
