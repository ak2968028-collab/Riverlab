from fastapi import APIRouter
from fastapi.concurrency import run_in_threadpool

from app.api.schema.river_schema import GeoLayerItem
from app.api.services import geoserver_svc

router = APIRouter()


@router.get("/layers", response_model=list[GeoLayerItem])
async def get_geo_layers():
    """Lists GeoServer vector and raster WMS layers published from media/."""
    return await run_in_threadpool(geoserver_svc.list_wms_layers)
