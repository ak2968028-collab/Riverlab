from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class BasinItem(BaseModel):
    ba_name: str
    river_count: int
    sub_basins: list[str]


class RiverSummary(BaseModel):
    river_code: int
    name: str
    ba_name: str
    sub_basin: str = ""


class RiverSearchResponse(BaseModel):
    total: int
    items: list[RiverSummary]


class RiverPressuresSchema(BaseModel):
    sewage: float = Field(36.0, ge=0)
    industrial: float = Field(10.5, ge=0)
    agriRunoff: float = Field(310.0, ge=0)
    solidWaste: float = Field(56.0, ge=0)
    extraction: float = Field(26.0, ge=0, le=95)
    sandMining: float = Field(32.0, ge=0, le=100)
    monsoonFlow: float = Field(28.0, ge=0.5)
    thermal: float = Field(27.0, ge=10, le=45)


class RiverRestorationSchema(BaseModel):
    stpPct: float = Field(15.0, ge=0, le=100)
    wetlandsHa: float = Field(2.0, ge=0, le=100)
    riparianTrees: int = Field(450, ge=0, le=20000)
    cetpPct: float = Field(20.0, ge=0, le=100)
    eFlowPct: float = Field(5.0, ge=0, le=100)
    trashBoomPct: float = Field(15.0, ge=0, le=100)


class RiverSceneResponse(BaseModel):
    river_code: int
    name: str
    ba_name: str
    sub_basin: str
    total_length_km: float
    bbox: list[float]
    center: list[float]
    centerline_3d: list[list[float]]
    geojson: dict[str, Any]
    reach_type: str
    study_km: float
    base_width_m: float
    bank_height_m: float
    slope_m_per_km: float
    danger_stage_m: float
    base_elevation_m: float
    has_ghats: bool
    settlement_density: float
    data_note: str
    baseline: RiverPressuresSchema


class ScenarioSimulateRequest(BaseModel):
    river_code: int = 26130
    pressures: RiverPressuresSchema
    restoration: RiverRestorationSchema = Field(default_factory=RiverRestorationSchema)


class ProfilePointSchema(BaseModel):
    km: float
    do_mg_l: float
    bod_mg_l: float
    turbidity_ntu: int


class ScenarioSimulateResponse(BaseModel):
    river_code: int
    river_name: str
    effective_flow_m3s: float
    depth_m: float
    velocity_ms: float
    stage_label: str
    do_sat_mg_l: float
    do_mg_l: float
    bod_mg_l: float
    cod_mg_l: float
    turbidity_ntu: int
    nitrate_mg_l: float
    wqi: int
    cpcb_class: str
    cpcb_label: str
    fish_survival_pct: int
    profile: list[ProfilePointSchema]


class ScenarioSaveRequest(BaseModel):
    river_code: int
    scenario_name: str = Field(..., min_length=2, max_length=120)
    notes: str | None = None
    pressures: RiverPressuresSchema
    restoration: RiverRestorationSchema = Field(default_factory=RiverRestorationSchema)


class ScenarioRecordOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    river_code: int
    scenario_name: str
    notes: str | None = None
    sewage_mld: float
    industrial_mld: float
    agri_runoff_kg_day: float
    solid_waste_t_mo: float
    extraction_pct: float
    sand_mining_pct: float
    monsoon_flow_m3s: float
    thermal_c: float
    stp_pct: float
    wetlands_ha: float
    riparian_trees: int
    cetp_pct: float
    eflow_pct: float
    trash_boom_pct: float
    wqi: int | None = None
    cpcb_class: str | None = None
    do_mg_l: float | None = None
    bod_mg_l: float | None = None
    created_at: datetime


class RasterGridRequest(BaseModel):
    mode: str = Field("wqi", pattern="^(wqi|flood|nutrients)$")
    pressures: RiverPressuresSchema
    restoration: RiverRestorationSchema = Field(default_factory=RiverRestorationSchema)
    rows: int = Field(84, ge=24, le=180)
    cols: int = Field(112, ge=24, le=240)


class RasterGridResponse(BaseModel):
    river_code: int
    river_name: str
    mode: str
    legend_title: str
    unit: str
    bounds: list[float]
    rows: int
    cols: int
    sim: ScenarioSimulateResponse
    grid: list[list[float]]


class PublishRasterResponse(BaseModel):
    workspace: str
    layer: str
    title: str
    bounds: list[float]


class GeoLayerItem(BaseModel):
    name: str
    title: str
    group: str
    workspace: str
    layer: str
