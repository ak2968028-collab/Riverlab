"""Builds and publishes initial River Corridor & Varuna-Ganga Impact GeoTIFF rasters to GeoServer."""
from __future__ import annotations

import sys
import time
import urllib.error

import numpy as np
import pyogrio
import rasterio
from rasterio.features import rasterize
from rasterio.transform import from_bounds

from app.api.schema.river_schema import RiverPressuresSchema, RiverRestorationSchema
from app.api.services import geoserver_svc, river_svc
from app.conf.logging import logger
from app.conf.settings import settings


def _box_blur(arr: np.ndarray, passes: int = 2) -> np.ndarray:
    out = arr.astype(np.float32)
    for _ in range(passes):
        p = np.pad(out, 1, mode="edge")
        out = (
            p[:-2, :-2] + p[:-2, 1:-1] + p[:-2, 2:]
            + p[1:-1, :-2] + p[1:-1, 1:-1] + p[1:-1, 2:]
            + p[2:, :-2] + p[2:, 1:-1] + p[2:, 2:]
        ) / 9.0
    return out


def publish_india_river_corridor_raster():
    """Creates a clean national River Corridor Density/Exposure GeoTIFF from River.shp and publishes to GeoServer."""
    settings.RASTERS_DIR.mkdir(parents=True, exist_ok=True)
    tif_path = settings.RASTERS_DIR / "river_corridor_risk.tif"

    # Bounding box covering mainland India
    west, south, east, north = 68.0, 6.5, 97.5, 37.2
    cols, rows = 960, 1000
    transform = from_bounds(west, south, east, north, cols, rows)

    logger.info("Building India River Corridor GeoTIFF from River.shp...")
    df = pyogrio.read_dataframe(settings.RIVER_SHP_PATH, columns=["River_Code"])
    burned = rasterize(
        ((geom, 95) for geom in df.geometry if geom is not None and not geom.is_empty),
        out_shape=(rows, cols),
        transform=transform,
        fill=0,
        all_touched=True,
        dtype="uint8",
    )
    smoothed = np.clip(_box_blur(burned, passes=2) * 1.45, 0, 100).astype(np.uint8)
    smoothed = np.where(smoothed < 4, 0, smoothed).astype(np.uint8)

    profile = {
        "driver": "GTiff",
        "height": rows,
        "width": cols,
        "count": 1,
        "dtype": "uint8",
        "crs": "EPSG:4326",
        "transform": transform,
        "nodata": 0,
        "compress": "LZW",
    }
    with rasterio.open(tif_path, "w", **profile) as dst:
        dst.write(smoothed, 1)

    ws = geoserver_svc.RASTER_WORKSPACE
    layer = "river_corridor_risk"
    geoserver_svc._ensure_workspace(ws)
    geoserver_svc._publish_style("river_impact", workspace=ws, sld=geoserver_svc.SCENARIO_IMPACT_SLD)

    store = f"/workspaces/{ws}/coveragestores/{layer}"
    if geoserver_svc._request("GET", store) != 404:
        geoserver_svc._request("DELETE", f"{store}?recurse=true&purge=all")
    geoserver_svc._request(
        "PUT",
        f"{store}/file.geotiff?configure=first&coverageName={layer}",
        tif_path.read_bytes(),
        content_type="image/tiff",
        timeout=180,
    )
    geoserver_svc._request(
        "PUT",
        f"{store}/coverages/{layer}",
        {"coverage": {"title": "India River Corridor Exposure Raster"}},
    )
    geoserver_svc._request(
        "PUT",
        f"/layers/{ws}:{layer}",
        {"layer": {"defaultStyle": {"name": "river_impact", "workspace": ws}}},
    )
    logger.info("GeoServer: published raster %s:%s", ws, layer)


def publish_default_varuna_raster():
    """Publishes default Varuna (26130) WQI corridor GeoTIFF so a river raster is immediately available."""
    scene = river_svc.get_river_scene(26130)
    b = scene["baseline"]
    geoserver_svc.publish_scenario_raster(
        26130,
        RiverPressuresSchema(**b),
        RiverRestorationSchema(),
        mode="wqi",
    )
    logger.info("GeoServer: published default Varuna WQI raster")


def main(timeout_s: int = 300, interval_s: int = 10) -> int:
    if not settings.GEOSERVER_URL:
        logger.info("GeoServer: GEOSERVER_URL not set, skipping rasters.")
        return 0
    deadline = time.monotonic() + timeout_s
    while True:
        try:
            publish_india_river_corridor_raster()
            publish_default_varuna_raster()
            return 0
        except (urllib.error.URLError, ConnectionError, TimeoutError, geoserver_svc.GeoServerError) as exc:
            logger.warning("GeoServer raster publish waiting/retrying: %s", exc)
            if time.monotonic() > deadline:
                logger.error("GeoServer: timed out publishing rasters: %s", exc)
                return 1
            time.sleep(interval_s)


if __name__ == "__main__":
    sys.exit(main())
