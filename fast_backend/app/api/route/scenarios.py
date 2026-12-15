from fastapi import APIRouter, HTTPException, Query
from fastapi.concurrency import run_in_threadpool

from app.api.schema.river_schema import (
    ScenarioRecordOut,
    ScenarioSaveRequest,
    ScenarioSimulateRequest,
    ScenarioSimulateResponse,
)
from app.api.services import river_svc
from app.database.config.dependency import db_read, db_write
from app.database.crud import river_crud
from app.database.models.river import RiverScenarioRecord

router = APIRouter()


@router.post("/simulate", response_model=ScenarioSimulateResponse)
async def simulate_scenario(payload: ScenarioSimulateRequest):
    """Run server-side Streeter-Phelps DO sag & CPCB water quality simulation."""
    try:
        return await run_in_threadpool(
            river_svc.simulate_hydrology, payload.river_code, payload.pressures, payload.restoration
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("", response_model=list[ScenarioRecordOut])
async def list_saved_scenarios(
    db: db_read,
    river_code: int | None = Query(None, description="Optional River_Code filter"),
    limit: int = Query(50, ge=1, le=200),
):
    return await river_crud.list_scenarios(db, river_code=river_code, limit=limit)


@router.post("", response_model=ScenarioRecordOut, status_code=201)
async def save_scenario(db: db_write, payload: ScenarioSaveRequest):
    """Persist a river scenario and its computed KPIs into PostGIS."""
    try:
        scene = await run_in_threadpool(river_svc.get_river_scene, payload.river_code)
        sim = await run_in_threadpool(
            river_svc.simulate_hydrology, payload.river_code, payload.pressures, payload.restoration
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    reach_row = await river_crud.upsert_reach(
        db,
        river_code=payload.river_code,
        name=scene["name"],
        ba_name=scene["ba_name"],
        sub_basin=scene["sub_basin"],
        total_length_km=scene["total_length_km"],
        reach_type=scene["reach_type"],
    )

    row = RiverScenarioRecord(
        river_id=reach_row.id,
        river_code=payload.river_code,
        scenario_name=payload.scenario_name,
        notes=payload.notes,
        sewage_mld=payload.pressures.sewage,
        industrial_mld=payload.pressures.industrial,
        agri_runoff_kg_day=payload.pressures.agriRunoff,
        solid_waste_t_mo=payload.pressures.solidWaste,
        extraction_pct=payload.pressures.extraction,
        sand_mining_pct=payload.pressures.sandMining,
        monsoon_flow_m3s=payload.pressures.monsoonFlow,
        thermal_c=payload.pressures.thermal,
        stp_pct=payload.restoration.stpPct,
        wetlands_ha=payload.restoration.wetlandsHa,
        riparian_trees=payload.restoration.riparianTrees,
        cetp_pct=payload.restoration.cetpPct,
        eflow_pct=payload.restoration.eFlowPct,
        trash_boom_pct=payload.restoration.trashBoomPct,
        wqi=sim["wqi"],
        cpcb_class=sim["cpcb_class"],
        do_mg_l=sim["do_mg_l"],
        bod_mg_l=sim["bod_mg_l"],
    )
    return await river_crud.create_scenario(db, row)
