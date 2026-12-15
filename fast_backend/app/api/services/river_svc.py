"""Fast shapefile indexer, 3D reach geometry builder, and Streeter-Phelps river simulation service."""
from __future__ import annotations

import hashlib
import math
import threading
from typing import Any

import numpy as np
import pyogrio
import shapely
from shapely.geometry import LineString, MultiLineString
from shapely.ops import linemerge

from app.api.schema.river_schema import RiverPressuresSchema, RiverRestorationSchema
from app.conf.logging import logger
from app.conf.settings import settings

_LOCK = threading.Lock()
_INDEX_CACHE: list[dict[str, Any]] | None = None
_BASINS_CACHE: list[dict[str, Any]] | None = None
_BY_CODE: dict[int, dict[str, Any]] | None = None
_SCENE_CACHE: dict[int, dict[str, Any]] = {}

FEATURED_CODES = [26130, 7656, 1, 26806, 18112, 8460, 4038, 8616]


def _clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def _haversine_km(coords: list[tuple[float, float]]) -> float:
    """Compute approximate geodesic length in km for a WGS84 polyline."""
    if len(coords) < 2:
        return 0.0
    total = 0.0
    r_km = 6371.0
    for (lon1, lat1), (lon2, lat2) in zip(coords[:-1], coords[1:]):
        p1, p2 = math.radians(lat1), math.radians(lat2)
        dp = math.radians(lat2 - lat1)
        dl = math.radians(lon2 - lon1)
        a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
        total += 2 * r_km * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1 - a)))
    return total


def _ensure_index() -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[int, dict[str, Any]]]:
    global _INDEX_CACHE, _BASINS_CACHE, _BY_CODE
    if _INDEX_CACHE is not None and _BASINS_CACHE is not None and _BY_CODE is not None:
        return _INDEX_CACHE, _BASINS_CACHE, _BY_CODE

    with _LOCK:
        if _INDEX_CACHE is not None and _BASINS_CACHE is not None and _BY_CODE is not None:
            return _INDEX_CACHE, _BASINS_CACHE, _BY_CODE

        shp_path = settings.RIVER_SHP_PATH
        if not shp_path.is_file():
            logger.warning("River shapefile not found at %s", shp_path)
            _INDEX_CACHE, _BASINS_CACHE, _BY_CODE = [], [], {}
            return _INDEX_CACHE, _BASINS_CACHE, _BY_CODE

        df = pyogrio.read_dataframe(shp_path, read_geometry=False)
        rows: list[dict[str, Any]] = []
        by_code: dict[int, dict[str, Any]] = {}
        basin_map: dict[str, dict[str, Any]] = {}

        for rec in df.to_dict("records"):
            code_raw = rec.get("River_Code")
            if code_raw is None or (isinstance(code_raw, float) and math.isnan(code_raw)):
                continue
            code = int(code_raw)
            basin = str(rec.get("ba_name") or "Other Basin").strip() or "Other Basin"
            sub_raw = rec.get("sub_basin")
            sub_basin = "" if sub_raw is None or (isinstance(sub_raw, float) and math.isnan(sub_raw)) else str(sub_raw).strip()
            name = str(rec.get("name") or f"River #{code}").strip() or f"River #{code}"

            item = {
                "river_code": code,
                "name": name,
                "ba_name": basin,
                "sub_basin": sub_basin,
            }
            rows.append(item)
            by_code[code] = item

            b_entry = basin_map.setdefault(basin, {"ba_name": basin, "river_count": 0, "sub_basins": set()})
            b_entry["river_count"] += 1
            if sub_basin:
                b_entry["sub_basins"].add(sub_basin)

        rows.sort(key=lambda r: (r["name"].lower(), r["river_code"]))
        basins = [
            {
                "ba_name": b["ba_name"],
                "river_count": b["river_count"],
                "sub_basins": sorted(b["sub_basins"]),
            }
            for b in sorted(basin_map.values(), key=lambda x: -x["river_count"])
        ]
        logger.info("Indexed %d rivers across %d basins from %s", len(rows), len(basins), shp_path.name)
        _INDEX_CACHE, _BASINS_CACHE, _BY_CODE = rows, basins, by_code
        return rows, basins, by_code


def list_basins() -> list[dict[str, Any]]:
    _, basins, _ = _ensure_index()
    return basins


def featured_rivers() -> list[dict[str, Any]]:
    _, _, by_code = _ensure_index()
    out = [by_code[c] for c in FEATURED_CODES if c in by_code]
    if not out:
        rows, _, _ = _ensure_index()
        out = rows[:8]
    return out


def search_rivers(basin: str = "", sub_basin: str = "", q: str = "", limit: int = 80) -> dict[str, Any]:
    rows, _, _ = _ensure_index()
    b_low = basin.strip().lower()
    sb_low = sub_basin.strip().lower()
    q_low = q.strip().lower()

    matched: list[dict[str, Any]] = []
    for r in rows:
        if b_low and r["ba_name"].lower() != b_low:
            continue
        if sb_low and r["sub_basin"].lower() != sb_low:
            continue
        if q_low and q_low not in r["name"].lower() and q_low not in str(r["river_code"]):
            continue
        matched.append(r)

    return {
        "total": len(matched),
        "items": matched[: max(1, min(limit, 300))],
    }


def _extract_primary_line(geom: Any) -> LineString:
    if isinstance(geom, LineString):
        return geom
    if isinstance(geom, MultiLineString):
        merged = linemerge(geom)
        if isinstance(merged, LineString):
            return merged
        if hasattr(merged, "geoms") and len(merged.geoms) > 0:
            return max(merged.geoms, key=lambda g: g.length)
        return max(geom.geoms, key=lambda g: g.length)
    raise ValueError(f"Unsupported geometry type: {type(geom)}")


def _resample_polyline(coords: list[tuple[float, float]], n_pts: int = 44) -> list[tuple[float, float]]:
    if len(coords) <= 2:
        return coords
    arr = np.asarray(coords, dtype=float)
    diffs = np.diff(arr, axis=0)
    seg_lens = np.hypot(diffs[:, 0], diffs[:, 1])
    cum = np.concatenate([[0.0], np.cumsum(seg_lens)])
    total = float(cum[-1])
    if total <= 1e-12:
        return [tuple(arr[0]), tuple(arr[-1])]
    targets = np.linspace(0.0, total, n_pts)
    xs = np.interp(targets, cum, arr[:, 0])
    ys = np.interp(targets, cum, arr[:, 1])
    return [(float(x), float(y)) for x, y in zip(xs, ys)]


def _normalize_to_world_3d(coords: list[tuple[float, float]]) -> list[list[float]]:
    pts = _resample_polyline(coords, 44)
    arr = np.asarray(pts, dtype=float)
    mean_lat = float(np.mean(arr[:, 1]))
    lon_scale = math.cos(math.radians(mean_lat)) * 111.32
    lat_scale = 110.57
    xy_km = np.column_stack([
        (arr[:, 0] - np.mean(arr[:, 0])) * lon_scale,
        (arr[:, 1] - np.mean(arr[:, 1])) * lat_scale,
    ])

    vec = xy_km[-1] - xy_km[0]
    angle = math.atan2(vec[1], vec[0]) if np.hypot(vec[0], vec[1]) > 1e-6 else 0.0
    c, s = math.cos(-angle), math.sin(-angle)
    rot = np.column_stack([xy_km[:, 0] * c - xy_km[:, 1] * s, xy_km[:, 0] * s + xy_km[:, 1] * c])

    span_x = max(float(np.max(rot[:, 0]) - np.min(rot[:, 0])), 1e-6)
    span_y = max(float(np.max(rot[:, 1]) - np.min(rot[:, 1])), 1e-6)

    sx = 22.0 / span_x
    sy = min(sx, 8.2 / span_y)
    cx = (float(np.max(rot[:, 0])) + float(np.min(rot[:, 0]))) / 2.0
    cy = (float(np.max(rot[:, 1])) + float(np.min(rot[:, 1]))) / 2.0

    return [
        [round(float((p[0] - cx) * sx), 3), round(float((p[1] - cy) * sy), 3)]
        for p in rot
    ]


def _dummy_hydrology(code: int, name: str, basin: str, length_km: float) -> dict[str, Any]:
    low = name.lower()
    seed = int(hashlib.md5(f"{code}:{name}".encode()).hexdigest()[:8], 16)
    jitter = ((seed % 100) / 100.0) - 0.5

    is_major = (
        any(k in low for k in ("ganga", "yamuna", "godavari", "narmada", "cauvery", "krishna", "brahmaputra", "mahanadi", "ghaghara"))
        or length_km > 350
    )
    is_urban_drain = any(k in low for k in ("nala", "drain", "aasi", "assi", "escape")) or length_km < 25

    if is_major:
        reach_type = "Mainstem River"
        study_km = round(min(12.0, max(6.5, length_km * 0.02)), 1)
        width_m = round(240 + (seed % 140), 0)
        bank_h, slope = 6.8, 0.11
        flow, sewage, ind = round(210 + (seed % 160), 1), round(55 + (seed % 35), 1), round(12 + (seed % 10), 1)
        agri, waste, extraction, mining = round(240 + (seed % 180), 0), round(68 + (seed % 40), 0), round(16 + (seed % 12), 0), round(24 + (seed % 22), 0)
        temp = round(26.0 + jitter * 2.5, 1)
    elif is_urban_drain:
        reach_type = "Urban Stream"
        study_km = round(min(5.5, max(2.8, length_km * 0.25)), 1)
        width_m = round(16 + (seed % 18), 0)
        bank_h, slope = 3.5, 0.28
        flow, sewage, ind = round(8 + (seed % 12), 1), round(34 + (seed % 24), 1), round(6 + (seed % 9), 1)
        agri, waste, extraction, mining = round(110 + (seed % 90), 0), round(52 + (seed % 32), 0), round(20 + (seed % 16), 0), round(12 + (seed % 18), 0)
        temp = round(28.5 + jitter * 2.0, 1)
    else:
        reach_type = "Tributary"
        study_km = round(min(8.5, max(4.2, length_km * 0.08)), 1)
        width_m = round(38 + (seed % 45), 0)
        bank_h, slope = 4.6, 0.21
        flow, sewage, ind = round(24 + (seed % 32), 1), round(20 + (seed % 22), 1), round(4 + (seed % 8), 1)
        agri, waste, extraction, mining = round(280 + (seed % 200), 0), round(36 + (seed % 26), 0), round(26 + (seed % 18), 0), round(26 + (seed % 24), 0)
        temp = round(27.0 + jitter * 2.5, 1)

    if "varuna" in low:
        reach_type, width_m, flow, sewage, ind, agri = "Tributary", 44, 28.0, 36.0, 10.5, 310.0

    return {
        "reach_type": reach_type,
        "study_km": study_km,
        "base_width_m": float(width_m),
        "bank_height_m": bank_h,
        "slope_m_per_km": slope,
        "danger_stage_m": round(bank_h * 0.9, 2),
        "base_elevation_m": 74.0 if basin == "Ganga" else 115.0 + (seed % 90),
        "has_ghats": bool(is_major or "varuna" in low or "aasi" in low),
        "settlement_density": 0.9 if is_urban_drain else 0.72 if is_major else 0.55,
        "data_note": (
            f"Real polyline geometry from River_india/River.shp (River_Code {code}, "
            f"{round(length_km, 1)} km total) paired with calibrated dummy hydrology & water-quality baselines."
        ),
        "baseline": {
            "sewage": sewage,
            "industrial": ind,
            "agriRunoff": agri,
            "solidWaste": waste,
            "extraction": extraction,
            "sandMining": mining,
            "monsoonFlow": flow,
            "thermal": temp,
        },
    }


def get_river_scene(river_code: int) -> dict[str, Any]:
    if river_code in _SCENE_CACHE:
        return _SCENE_CACHE[river_code]

    _, _, by_code = _ensure_index()
    meta = by_code.get(river_code)
    if meta is None:
        raise KeyError(f"River_Code {river_code} not found")

    df = pyogrio.read_dataframe(settings.RIVER_SHP_PATH, where=f"River_Code = {int(river_code)}")
    if df.empty:
        raise KeyError(f"Geometry for River_Code {river_code} not found")

    geom = df.geometry.iloc[0]
    line = _extract_primary_line(geom)
    raw_coords = [(float(x), float(y)) for x, y in line.coords]
    length_km = round(_haversine_km(raw_coords), 2)

    # Preserve actual River.shp vertices (only tiny tolerance if extremely dense)
    n_verts = len(raw_coords)
    exact_geom = shapely.simplify(geom, 0.0001, preserve_topology=True) if n_verts > 12000 else geom
    geojson = {
        "type": "Feature",
        "properties": meta,
        "geometry": shapely.geometry.mapping(exact_geom),
    }

    minx, miny, maxx, maxy = [round(float(v), 5) for v in geom.bounds]
    center = [round((minx + maxx) / 2, 5), round((miny + maxy) / 2, 5)]
    centerline_3d = _normalize_to_world_3d(raw_coords)
    hydro = _dummy_hydrology(river_code, meta["name"], meta["ba_name"], length_km)

    result = {
        **meta,
        "total_length_km": length_km,
        "bbox": [minx, miny, maxx, maxy],
        "center": center,
        "centerline_3d": centerline_3d,
        "geojson": geojson,
        **hydro,
    }
    if len(_SCENE_CACHE) > 48:
        _SCENE_CACHE.pop(next(iter(_SCENE_CACHE)))
    _SCENE_CACHE[river_code] = result
    return result


def simulate_hydrology(
    river_code: int,
    p: RiverPressuresSchema,
    r: RiverRestorationSchema,
) -> dict[str, Any]:
    """Runs server-side Streeter-Phelps DO sag & CPCB classification for a river reach."""
    scene = get_river_scene(river_code)
    base_flow = float(scene["baseline"]["monsoonFlow"])
    bank_h = float(scene["bank_height_m"])
    slope = float(scene["slope_m_per_km"])
    danger_stage = float(scene["danger_stage_m"])
    study_km = float(scene["study_km"])
    reach_type = str(scene["reach_type"])

    e_flow_bonus = base_flow * (r.eFlowPct / 100.0) * 0.85
    raw_inflow = max(1.5, p.monsoonFlow + e_flow_bonus)
    effective_flow = max(0.8, raw_inflow * (1.0 - _clamp(p.extraction, 0, 92) / 100.0))

    q_ref = max(base_flow, 12.0)
    q_ratio = effective_flow / q_ref
    depth_m = _clamp(bank_h * 0.46 * (q_ratio ** 0.42), 0.35, bank_h * 1.38)
    velocity_ms = _clamp(0.48 * (q_ratio ** 0.32) * math.sqrt(slope / 0.18), 0.12, 2.65)
    flood_ratio = depth_m / danger_stage

    stage_label = (
        "Flood Alert"
        if flood_ratio >= 1.0
        else "High Flow"
        if flood_ratio >= 0.78
        else "Lean Flow"
        if q_ratio < 0.45
        else "Normal"
    )

    riparian_filter = min(0.68, (r.riparianTrees / 5000.0) * 0.45 + (r.wetlandsHa / 40.0) * 0.35)
    wetland_polish = max(0.42, 1.0 - (r.wetlandsHa / 40.0) * 0.55)

    sewage_eff = p.sewage * (1.0 - r.stpPct / 100.0) * wetland_polish
    ind_eff = p.industrial * (1.0 - r.cetpPct / 100.0)
    agri_eff = p.agriRunoff * (1.0 - riparian_filter * 0.82)
    erosion_eff = p.sandMining * max(0.25, 1.0 - (r.riparianTrees / 5000.0) * 0.65)

    q_sew = sewage_eff * 0.011574
    q_ind = ind_eff * 0.011574
    total_q = effective_flow + q_sew + q_ind

    bod_mg_l = _clamp((effective_flow * 1.4 + q_sew * 220 + q_ind * 160 + (agri_eff * 0.25) / 86.4) / total_q, 0.8, 85.0)
    cod_mg_l = _clamp((effective_flow * 6.0 + q_sew * 380 + q_ind * 620) / total_q, 4.0, 240.0)
    nitrate_mg_l = _clamp(0.4 + (agri_eff * 0.45 + q_sew * 28.0 * 86.4) / (total_q * 86.4), 0.3, 38.0)
    turbidity_ntu = _clamp(6.0 + erosion_eff * 0.95 + (q_ratio ** 1.1) * 14.0 + q_sew * 3.5 + ind_eff * 0.6, 4.0, 260.0)

    T = _clamp(p.thermal, 15.0, 40.0)
    do_sat = _clamp(14.652 - 0.41022 * T + 0.007991 * T * T - 0.000077774 * T * T * T, 6.4, 9.8)
    k1 = 0.28 * (1.047 ** (T - 20.0))
    k2 = _clamp((3.2 * (velocity_ms ** 0.5)) / (max(depth_m, 0.4) ** 1.35), 0.22, 5.8)

    load_ratio = (q_sew + q_ind) / total_q
    upstream_lag = _clamp(0.45 + (1.0 - min(1.0, velocity_ms)) * 0.85, 0.35, 1.45)
    init_deficit = _clamp(max(0.35, do_sat - 7.6) + load_ratio * 14.0 + (bod_mg_l - 2.0) * 0.08, 0.3, do_sat - 1.2)
    ult_bod = bod_mg_l * 1.46

    n_pts = 13
    profile = []
    min_do = do_sat
    for i in range(n_pts):
        km = (i / (n_pts - 1)) * study_km
        t_reach = (km * 1000.0) / (velocity_ms * 86400.0)
        t_days = upstream_lag * 0.4 + t_reach * (2.6 + (1.8 if reach_type == "Urban Stream" else 0.8))
        exp1 = math.exp(-k1 * t_days)
        exp2 = math.exp(-k2 * t_days)
        bod_km = max(0.8, bod_mg_l * math.exp(-k1 * t_reach))
        if abs(k2 - k1) < 1e-3:
            deficit = (k1 * ult_bod * t_days + init_deficit) * exp1
        else:
            deficit = ((k1 * ult_bod) / (k2 - k1)) * (exp1 - exp2) + init_deficit * exp2
        eutroph_drag = _clamp((nitrate_mg_l - 2.5) * 0.09 * (1.0 - min(0.85, velocity_ms * 0.6)), 0.0, 1.6)
        do_km = _clamp(do_sat - deficit - eutroph_drag * (0.3 + 0.7 * (i / (n_pts - 1))), 0.2, do_sat)
        turb_km = max(4.0, turbidity_ntu * (1.0 - 0.14 * (i / (n_pts - 1))))
        min_do = min(min_do, do_km)
        profile.append({
            "km": round(km, 1),
            "do_mg_l": round(do_km, 2),
            "bod_mg_l": round(bod_km, 1),
            "turbidity_ntu": round(turb_km),
        })

    do_mg_l = round(min_do, 2)
    pathogen_dieoff = (r.stpPct / 100.0) * 1.15 + (r.wetlandsHa / 40.0) * 0.75
    fecal_log10 = _clamp(1.8 + math.log10(1.0 + (sewage_eff * 1800.0) / total_q) - pathogen_dieoff, 1.5, 7.2)

    q_do = _clamp(((do_mg_l - 0.5) / max(do_sat * 0.88 - 0.5, 5.5)) * 100.0, 0.0, 100.0)
    q_bod = _clamp(100.0 - ((bod_mg_l - 1.5) / 14.0) * 100.0, 0.0, 100.0)
    q_cod = _clamp(100.0 - ((cod_mg_l - 8.0) / 70.0) * 100.0, 0.0, 100.0)
    q_fecal = _clamp(100.0 - ((fecal_log10 - 2.0) / 3.8) * 100.0, 0.0, 100.0)
    q_turb = _clamp(100.0 - ((turbidity_ntu - 5.0) / 110.0) * 100.0, 0.0, 100.0)
    q_nit = _clamp(100.0 - ((nitrate_mg_l - 1.0) / 20.0) * 100.0, 0.0, 100.0)
    wqi = round(_clamp(0.30 * q_do + 0.26 * q_bod + 0.16 * q_fecal + 0.12 * q_cod + 0.09 * q_turb + 0.07 * q_nit, 5.0, 98.0))

    if do_mg_l >= 6.0 and bod_mg_l <= 2.0 and fecal_log10 <= 2.4:
        cpcb_class, cpcb_label = "Class A", "Drinking Source (after disinfection)"
    elif do_mg_l >= 5.0 and bod_mg_l <= 3.0 and fecal_log10 <= 3.1:
        cpcb_class, cpcb_label = "Class B", "Outdoor Bathing Safe (CPCB Target)"
    elif do_mg_l >= 4.0 and bod_mg_l <= 4.5:
        cpcb_class, cpcb_label = "Class C", "Drinking Source (conventional treatment)"
    elif do_mg_l >= 3.2 and bod_mg_l <= 9.0:
        cpcb_class, cpcb_label = "Class D", "Wildlife & Fisheries Propagation"
    else:
        cpcb_class, cpcb_label = "Class E", "Severely Stressed / Irrigation Only"

    fish_pct = round(_clamp(((do_mg_l - 1.5) / 4.2) * 100.0 - (18.0 if cod_mg_l > 60.0 else 0.0), 4.0, 100.0))

    return {
        "river_code": river_code,
        "river_name": scene["name"],
        "effective_flow_m3s": round(effective_flow, 1),
        "depth_m": round(depth_m, 2),
        "velocity_ms": round(velocity_ms, 2),
        "stage_label": stage_label,
        "do_sat_mg_l": round(do_sat, 2),
        "do_mg_l": do_mg_l,
        "bod_mg_l": round(bod_mg_l, 1),
        "cod_mg_l": round(cod_mg_l, 1),
        "turbidity_ntu": round(turbidity_ntu),
        "nitrate_mg_l": round(nitrate_mg_l, 1),
        "wqi": wqi,
        "cpcb_class": cpcb_class,
        "cpcb_label": cpcb_label,
        "fish_survival_pct": fish_pct,
        "profile": profile,
    }
