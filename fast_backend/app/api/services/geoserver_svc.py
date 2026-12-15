"""GeoServer REST client and scenario GeoTIFF / spatial raster generator."""
from __future__ import annotations

import base64
import json
import math
import tempfile
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

import numpy as np
import pyogrio
import rasterio
from rasterio.transform import from_bounds
from shapely.geometry import LineString, MultiLineString

from app.api.schema.river_schema import RiverPressuresSchema, RiverRestorationSchema
from app.api.services import river_svc
from app.conf.logging import logger
from app.conf.settings import settings

WORKSPACE = settings.GEOSERVER_WORKSPACE
DATASTORE = settings.GEOSERVER_DATASTORE
RASTER_WORKSPACE = settings.GEOSERVER_RASTER_WORKSPACE


class GeoServerError(RuntimeError):
    pass


def _send(method: str, url: str, body: Any = None, content_type: str = "application/json", timeout: int = 30):
    if not settings.GEOSERVER_URL:
        raise GeoServerError("GEOSERVER_URL is not configured")
    if isinstance(body, (dict, list)):
        body = json.dumps(body).encode()
    credentials = f"{settings.GEOSERVER_USERNAME}:{settings.GEOSERVER_PASSWORD}".encode()
    req = urllib.request.Request(
        url,
        method=method,
        data=body,
        headers={
            "Authorization": "Basic " + base64.b64encode(credentials).decode(),
            "Content-Type": content_type,
            "Accept": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            return res.status, res.read()
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return 404, b""
        raise GeoServerError(
            f"GeoServer {method} {url} failed: {e.code} {e.read().decode(errors='replace')[:300]}"
        )


def _request(method: str, path: str, body: Any = None, content_type: str = "application/json", timeout: int = 30) -> int:
    return _send(method, f"{settings.GEOSERVER_URL}/rest{path}", body, content_type, timeout)[0]


def rest_get(path: str, timeout: int = 30) -> Any:
    status, body = _send("GET", f"{settings.GEOSERVER_URL}/rest{path}", timeout=timeout)
    if status == 404:
        return None
    return json.loads(body) if path.split("?")[0].endswith(".json") else body


def _ensure(path: str, create_path: str, body: Any):
    if _request("GET", path) == 404:
        _request("POST", create_path, body)


def _ensure_workspace(workspace: str):
    _ensure(f"/workspaces/{workspace}", "/workspaces", {"workspace": {"name": workspace}})


def _publish_style(style: str, workspace: str, sld: bytes):
    path = f"/workspaces/{workspace}/styles"
    if _request("GET", f"{path}/{style}") == 404:
        _request("POST", f"{path}?name={style}", sld, content_type="application/vnd.ogc.sld+xml")
    else:
        _request("PUT", f"{path}/{style}", sld, content_type="application/vnd.ogc.sld+xml")


SCENARIO_IMPACT_SLD = b"""<?xml version="1.0" encoding="UTF-8"?>
<StyledLayerDescriptor version="1.0.0" xmlns="http://www.opengis.net/sld" xmlns:ogc="http://www.opengis.net/ogc">
  <NamedLayer>
    <Name>river_impact</Name>
    <UserStyle>
      <Title>River Corridor Impact (0 Clean - 100 Severe)</Title>
      <FeatureTypeStyle>
        <Rule>
          <RasterSymbolizer>
            <Opacity>0.78</Opacity>
            <ColorMap type="ramp">
              <ColorMapEntry color="#0284c7" quantity="1" opacity="0.25" label="Clean / Baseline"/>
              <ColorMapEntry color="#22c55e" quantity="25" opacity="0.55" label="Low Stress"/>
              <ColorMapEntry color="#eab308" quantity="50" opacity="0.72" label="Moderate Stress"/>
              <ColorMapEntry color="#f97316" quantity="75" opacity="0.85" label="High Stress"/>
              <ColorMapEntry color="#dc2626" quantity="100" opacity="0.95" label="Critical / Flood"/>
            </ColorMap>
          </RasterSymbolizer>
        </Rule>
      </FeatureTypeStyle>
    </UserStyle>
  </NamedLayer>
</StyledLayerDescriptor>"""


def _coords_from_geom(geom: Any) -> list[list[tuple[float, float]]]:
    if isinstance(geom, LineString):
        return [[(float(x), float(y)) for x, y in geom.coords]]
    if isinstance(geom, MultiLineString):
        return [[(float(x), float(y)) for x, y in g.coords] for g in geom.geoms]
    return []


def compute_river_raster(
    river_code: int,
    pressures: RiverPressuresSchema,
    restoration: RiverRestorationSchema,
    mode: str = "wqi",
    rows: int = 84,
    cols: int = 112,
) -> dict[str, Any]:
    """
    Computes a spatial raster matrix [rows x cols] in WGS84 around the river's real polyline
    showing spatial dispersion of Water Quality stress, Flood inundation extent, or Nutrient/Turbidity plume.
    """
    scene = river_svc.get_river_scene(river_code)
    sim = river_svc.simulate_hydrology(river_code, pressures, restoration)

    df = pyogrio.read_dataframe(settings.RIVER_SHP_PATH, where=f"River_Code = {int(river_code)}")
    geom = df.geometry.iloc[0]
    minx, miny, maxx, maxy = [float(v) for v in geom.bounds]

    span_x = max(maxx - minx, 0.08)
    span_y = max(maxy - miny, 0.08)
    pad_x = max(0.04, span_x * 0.22)
    pad_y = max(0.04, span_y * 0.22)
    b_west, b_south, b_east, b_north = minx - pad_x, miny - pad_y, maxx + pad_x, maxy + pad_y

    # Keep dense vertices along the actual river line for accurate corridor rasterization
    lines = _coords_from_geom(geom)
    pts: list[tuple[float, float]] = []
    for line in lines:
        step = max(1, len(line) // 600)
        pts.extend(line[::step])
        if line and line[-1] != pts[-1]:
            pts.append(line[-1])
    pts_arr = np.asarray(pts, dtype=float)
    n_pts = len(pts_arr)
    t_along = np.linspace(0.0, 1.0, n_pts)

    mean_lat = (b_south + b_north) / 2.0
    km_per_deg_lon = 111.32 * math.cos(math.radians(mean_lat))
    km_per_deg_lat = 110.57

    # Grid cell centers (top-to-bottom rows so row 0 is north)
    xs = np.linspace(b_west, b_east, cols)
    ys = np.linspace(b_north, b_south, rows)
    gx, gy = np.meshgrid(xs, ys)  # (rows, cols)

    # Vectorized nearest river vertex & downstream coordinate t_along
    dx = (gx[..., None] - pts_arr[None, None, :, 0]) * km_per_deg_lon
    dy = (gy[..., None] - pts_arr[None, None, :, 1]) * km_per_deg_lat
    dist2 = dx * dx + dy * dy
    nearest_idx = np.argmin(dist2, axis=2)
    dist_km = np.sqrt(np.take_along_axis(dist2, nearest_idx[..., None], axis=2)[..., 0])
    along_frac = t_along[nearest_idx]

    # Bandwidth in km scales with river reach size
    corridor_km = max(1.5, min(14.0, max(span_x * km_per_deg_lon, span_y * km_per_deg_lat) * 0.09))

    if mode == "flood":
        # Flood extent spreads further onto floodplains as depth / danger_stage rises
        danger = float(scene["danger_stage_m"])
        flood_ratio = sim["depth_m"] / max(danger, 0.5)
        spread_km = corridor_km * (0.45 + 1.35 * max(0.0, flood_ratio - 0.35))
        intensity = np.exp(-((dist_km / max(spread_km, 0.3)) ** 1.6)) * min(1.0, 0.35 + flood_ratio * 0.65)
        # Slightly deeper inundation downstream
        intensity = np.clip(intensity * (0.85 + 0.3 * along_frac), 0.0, 1.0)
        legend_title = f"Flood Inundation Risk ({sim['stage_label']} · {sim['depth_m']} m)"
        unit = "risk index"
    elif mode == "nutrients":
        # Agricultural runoff + turbidity plume concentrated along middle & lower corridor
        turb_norm = min(1.0, sim["turbidity_ntu"] / 140.0)
        nit_norm = min(1.0, sim["nitrate_mg_l"] / 20.0)
        combined = min(1.0, 0.55 * turb_norm + 0.45 * nit_norm)
        spread_km = corridor_km * (0.7 + 0.6 * combined)
        intensity = np.exp(-((dist_km / max(spread_km, 0.3)) ** 1.7)) * (0.25 + 0.75 * combined)
        intensity = np.clip(intensity * (0.7 + 0.45 * along_frac), 0.0, 1.0)
        legend_title = f"Nutrients & Turbidity ({sim['turbidity_ntu']} NTU · NO₃ {sim['nitrate_mg_l']} mg/L)"
        unit = "plume index"
    else:
        # Water Quality Stress / DO Sag corridor: peaks along downstream urban/sewage stretch
        wqi_stress = max(0.05, (100.0 - sim["wqi"]) / 95.0)
        sag_profile = 0.65 + 0.55 * np.sin(np.clip(along_frac, 0.0, 1.0) * math.pi * 0.85)
        spread_km = corridor_km * (0.55 + 0.75 * wqi_stress)
        intensity = np.exp(-((dist_km / max(spread_km, 0.3)) ** 1.65)) * wqi_stress * sag_profile
        intensity = np.clip(intensity, 0.0, 1.0)
        legend_title = f"Water Quality Stress ({sim['cpcb_class']} · WQI {sim['wqi']}/100)"
        unit = "stress index"

    # Mask far cells (< 0.04) to 0 for crisp overlay
    grid = np.where(intensity >= 0.04, np.round(intensity, 3), 0.0)

    return {
        "river_code": river_code,
        "river_name": scene["name"],
        "mode": mode,
        "legend_title": legend_title,
        "unit": unit,
        "bounds": [round(b_south, 5), round(b_west, 5), round(b_north, 5), round(b_east, 5)],
        "rows": rows,
        "cols": cols,
        "sim": sim,
        "grid": grid.tolist(),
    }


def publish_scenario_raster(
    river_code: int,
    pressures: RiverPressuresSchema,
    restoration: RiverRestorationSchema,
    mode: str = "wqi",
) -> dict[str, Any]:
    """Writes a real 0..100 GeoTIFF for the river scenario and publishes it to GeoServer."""
    data = compute_river_raster(river_code, pressures, restoration, mode=mode, rows=140, cols=180)
    south, west, north, east = data["bounds"]
    arr = np.clip(np.asarray(data["grid"], dtype=np.float32) * 100.0, 0.0, 100.0).astype(np.uint8)

    layer_name = f"river_{river_code}_{mode}"
    _ensure_workspace(RASTER_WORKSPACE)
    _publish_style("river_impact", workspace=RASTER_WORKSPACE, sld=SCENARIO_IMPACT_SLD)

    with tempfile.NamedTemporaryFile(suffix=".tif", delete=False) as tmp:
        tmp_path = Path(tmp.name)

    try:
        transform = from_bounds(west, south, east, north, data["cols"], data["rows"])
        profile = {
            "driver": "GTiff",
            "height": data["rows"],
            "width": data["cols"],
            "count": 1,
            "dtype": "uint8",
            "crs": "EPSG:4326",
            "transform": transform,
            "nodata": 0,
            "compress": "LZW",
        }
        with rasterio.open(tmp_path, "w", **profile) as dst:
            dst.write(arr, 1)

        store = f"/workspaces/{RASTER_WORKSPACE}/coveragestores/{layer_name}"
        if _request("GET", store) != 404:
            _request("DELETE", f"{store}?recurse=true&purge=all")

        _request(
            "PUT",
            f"{store}/file.geotiff?configure=first&coverageName={layer_name}",
            tmp_path.read_bytes(),
            content_type="image/tiff",
            timeout=120,
        )
        _request(
            "PUT",
            f"{store}/coverages/{layer_name}",
            {"coverage": {"title": f"{data['river_name']} — {data['legend_title']}"}},
        )
        _request(
            "PUT",
            f"/layers/{RASTER_WORKSPACE}:{layer_name}",
            {"layer": {"defaultStyle": {"name": "river_impact", "workspace": RASTER_WORKSPACE}}},
        )
    finally:
        tmp_path.unlink(missing_ok=True)

    return {
        "workspace": RASTER_WORKSPACE,
        "layer": f"{RASTER_WORKSPACE}:{layer_name}",
        "title": data["legend_title"],
        "bounds": data["bounds"],
    }


def list_wms_layers() -> list[dict[str, str]]:
    """Returns curated GeoServer WMS vector & raster layers available for the map."""
    layers = [
        {"name": "boundary", "title": "Study Boundary (Boundary.shp)", "group": "vector", "workspace": WORKSPACE, "layer": f"{WORKSPACE}:boundary"},
        {"name": "river_india", "title": "India Rivers Network (River.shp)", "group": "vector", "workspace": WORKSPACE, "layer": f"{WORKSPACE}:river_india"},
        {"name": "villages", "title": "Census Villages (Villages.shp)", "group": "vector", "workspace": WORKSPACE, "layer": f"{WORKSPACE}:villages"},
        {"name": "up_cadastrals", "title": "UP Cadastral Parcels (GPKG)", "group": "vector", "workspace": WORKSPACE, "layer": f"{WORKSPACE}:up_cadastrals"},
        {"name": "river_corridor_risk", "title": "India River Corridor Raster", "group": "raster", "workspace": RASTER_WORKSPACE, "layer": f"{RASTER_WORKSPACE}:river_corridor_risk"},
    ]
    if settings.GEOSERVER_URL:
        try:
            res = rest_get(f"/workspaces/{RASTER_WORKSPACE}/coverages.json") or {}
            covs = (res.get("coverages") or {}).get("coverage") or []
            seen = {l["layer"] for l in layers}
            for c in covs:
                nm = c.get("name")
                full = f"{RASTER_WORKSPACE}:{nm}"
                if nm and full not in seen:
                    layers.append({"name": nm, "title": nm.replace("_", " ").title(), "group": "raster", "workspace": RASTER_WORKSPACE, "layer": full})
        except Exception as exc:
            logger.debug("GeoServer raster listing skipped: %s", exc)
    return layers
