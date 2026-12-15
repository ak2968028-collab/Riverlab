"""Publishes media/ vector layers (Boundary.shp, River.shp, Villages.shp, UttarPradesh_Cadastrals.gpkg) to GeoServer."""
from __future__ import annotations

import sys
import time
import urllib.error
from pathlib import Path

from app.api.services.geoserver_svc import (
    WORKSPACE,
    GeoServerError,
    _ensure,
    _ensure_workspace,
    _publish_style,
    _request,
)
from app.conf.logging import logger
from app.conf.settings import settings

SLD_DIR = Path(__file__).resolve().parents[2] / "geoserver"
if not SLD_DIR.is_dir():
    SLD_DIR = settings.MEDIA_DIR.parent / "geoserver"

# Mounted inside GeoServer container via docker-compose.yml: ./fast_backend/media -> /opt/geoserver/media
GS_MEDIA = "/opt/geoserver/media"

BOUNDARY_SLD = b"""<?xml version="1.0" encoding="UTF-8"?>
<StyledLayerDescriptor version="1.0.0" xmlns="http://www.opengis.net/sld" xmlns:ogc="http://www.opengis.net/ogc">
  <NamedLayer><Name>boundary</Name><UserStyle><Title>Boundary Outline</Title>
    <FeatureTypeStyle><Rule>
      <PolygonSymbolizer>
        <Stroke><CssParameter name="stroke">#f59e0b</CssParameter><CssParameter name="stroke-width">2.2</CssParameter></Stroke>
      </PolygonSymbolizer>
    </Rule></FeatureTypeStyle>
  </UserStyle></NamedLayer>
</StyledLayerDescriptor>"""

RIVER_SLD = b"""<?xml version="1.0" encoding="UTF-8"?>
<StyledLayerDescriptor version="1.0.0" xmlns="http://www.opengis.net/sld" xmlns:ogc="http://www.opengis.net/ogc">
  <NamedLayer><Name>river_india</Name><UserStyle><Title>Indian River Network</Title>
    <FeatureTypeStyle><Rule>
      <LineSymbolizer>
        <Stroke><CssParameter name="stroke">#38bdf8</CssParameter><CssParameter name="stroke-width">1.5</CssParameter><CssParameter name="stroke-opacity">0.9</CssParameter></Stroke>
      </LineSymbolizer>
    </Rule></FeatureTypeStyle>
  </UserStyle></NamedLayer>
</StyledLayerDescriptor>"""

VILLAGES_SLD = b"""<?xml version="1.0" encoding="UTF-8"?>
<StyledLayerDescriptor version="1.0.0" xmlns="http://www.opengis.net/sld" xmlns:ogc="http://www.opengis.net/ogc">
  <NamedLayer><Name>villages</Name><UserStyle><Title>Census Villages (zoom in)</Title>
    <FeatureTypeStyle><Rule>
      <MaxScaleDenominator>300000</MaxScaleDenominator>
      <PolygonSymbolizer>
        <Fill><CssParameter name="fill">#ffffff</CssParameter><CssParameter name="fill-opacity">0.06</CssParameter></Fill>
        <Stroke><CssParameter name="stroke">#facc15</CssParameter><CssParameter name="stroke-width">0.8</CssParameter><CssParameter name="stroke-opacity">0.75</CssParameter></Stroke>
      </PolygonSymbolizer>
    </Rule></FeatureTypeStyle>
  </UserStyle></NamedLayer>
</StyledLayerDescriptor>"""

CADASTRAL_SLD = b"""<?xml version="1.0" encoding="UTF-8"?>
<StyledLayerDescriptor version="1.0.0" xmlns="http://www.opengis.net/sld" xmlns:ogc="http://www.opengis.net/ogc">
  <NamedLayer><Name>up_cadastrals</Name><UserStyle><Title>UP Cadastral Parcels (zoom in)</Title>
    <FeatureTypeStyle><Rule>
      <MaxScaleDenominator>45000</MaxScaleDenominator>
      <PolygonSymbolizer>
        <Fill><CssParameter name="fill">#4ade80</CssParameter><CssParameter name="fill-opacity">0.08</CssParameter></Fill>
        <Stroke><CssParameter name="stroke">#86efac</CssParameter><CssParameter name="stroke-width">0.6</CssParameter><CssParameter name="stroke-opacity">0.8</CssParameter></Stroke>
      </PolygonSymbolizer>
    </Rule></FeatureTypeStyle>
  </UserStyle></NamedLayer>
</StyledLayerDescriptor>"""


def _apply_style(layer_name: str, style_name: str, sld_bytes: bytes):
    _publish_style(style_name, workspace=WORKSPACE, sld=sld_bytes)
    _request("PUT", f"/layers/{WORKSPACE}:{layer_name}", {"layer": {"defaultStyle": {"name": style_name, "workspace": WORKSPACE}}})


def publish_shapefile_external(store_name: str, layer_name: str, native_name: str, container_shp_path: str, title: str, sld_bytes: bytes):
    _ensure_workspace(WORKSPACE)
    store_path = f"/workspaces/{WORKSPACE}/datastores/{store_name}"
    body = {
        "dataStore": {
            "name": store_name,
            "description": title,
            "connectionParameters": {
                "entry": [
                    {"@key": "url", "$": f"file://{container_shp_path}"},
                    {"@key": "charset", "$": "UTF-8"},
                    {"@key": "create spatial index", "$": "true"},
                ]
            },
        }
    }
    _ensure(store_path, f"/workspaces/{WORKSPACE}/datastores", body)
    ft_path = f"{store_path}/featuretypes"
    _ensure(
        f"{ft_path}/{layer_name}",
        ft_path,
        {"featureType": {"name": layer_name, "nativeName": native_name, "title": title, "srs": "EPSG:4326", "numDecimals": 6}},
    )
    _apply_style(layer_name, layer_name, sld_bytes)
    logger.info("GeoServer: published shapefile %s:%s", WORKSPACE, layer_name)


def publish_geopackage_external(store_name: str, layer_name: str, native_name: str, container_gpkg_path: str, title: str, sld_bytes: bytes):
    _ensure_workspace(WORKSPACE)
    store_path = f"/workspaces/{WORKSPACE}/datastores/{store_name}"
    body = {
        "dataStore": {
            "name": store_name,
            "type": "GeoPackage",
            "description": title,
            "connectionParameters": {
                "entry": [
                    {"@key": "database", "$": container_gpkg_path},
                    {"@key": "dbtype", "$": "geopkg"},
                    {"@key": "read_only", "$": "true"},
                ]
            },
        }
    }
    _ensure(store_path, f"/workspaces/{WORKSPACE}/datastores", body)
    ft_path = f"{store_path}/featuretypes"
    _ensure(
        f"{ft_path}/{layer_name}",
        ft_path,
        {"featureType": {"name": layer_name, "nativeName": native_name, "title": title, "srs": "EPSG:4326", "numDecimals": 6}},
    )
    _apply_style(layer_name, layer_name, sld_bytes)
    logger.info("GeoServer: published GeoPackage %s:%s", WORKSPACE, layer_name)


def publish_all():
    if settings.BOUNDARY_SHP_PATH.exists():
        publish_shapefile_external(
            "boundary_store", "boundary", "Boundary",
            f"{GS_MEDIA}/Boundary/Boundary.shp", "India Study Boundary", BOUNDARY_SLD,
        )
    if settings.RIVER_SHP_PATH.exists():
        publish_shapefile_external(
            "river_india_store", "river_india", "River",
            f"{GS_MEDIA}/River_india/River.shp", "India River Network (River.shp)", RIVER_SLD,
        )
    if settings.VILLAGES_SHP_PATH.exists():
        publish_shapefile_external(
            "villages_store", "villages", "Villages",
            f"{GS_MEDIA}/Villages/Villages.shp", "India Census Villages (zoom in)", VILLAGES_SLD,
        )
    if settings.UP_CADASTRAL_GPKG_PATH.exists():
        publish_geopackage_external(
            "up_cadastrals_store", "up_cadastrals", "cadastral",
            f"{GS_MEDIA}/UttarPradesh_Cadastrals.gpkg", "Uttar Pradesh Cadastral Parcels (zoom in)", CADASTRAL_SLD,
        )


def main(timeout_s: int = 300, interval_s: int = 10) -> int:
    if not settings.GEOSERVER_URL:
        logger.info("GeoServer: GEOSERVER_URL not set, skipping.")
        return 0
    deadline = time.monotonic() + timeout_s
    while True:
        try:
            publish_all()
            return 0
        except (urllib.error.URLError, ConnectionError, TimeoutError, GeoServerError) as exc:
            logger.warning("GeoServer vector publish waiting/retrying: %s", exc)
            if time.monotonic() > deadline:
                logger.error("GeoServer: timed out publishing vector layers: %s", exc)
                return 1
            time.sleep(interval_s)


if __name__ == "__main__":
    sys.exit(main())
