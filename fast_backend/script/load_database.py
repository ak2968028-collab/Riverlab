"""Loads initial river metadata & dummy scenarios into PostGIS (run via fast_backend/start.sh)."""
from __future__ import annotations

import asyncio

from sqlalchemy import func, select

from app.api.schema.river_schema import RiverPressuresSchema, RiverRestorationSchema
from app.api.services import river_svc
from app.conf.logging import logger
from app.database.config.dependency import write_session_ctx
from app.database.config.session import engine
from app.database.crud import river_crud
from app.database.models import Base, RiverReachRecord, RiverScenarioRecord


async def seed_database():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    featured = river_svc.featured_rivers()
    async with write_session_ctx() as db:
        for item in featured:
            scene = river_svc.get_river_scene(item["river_code"])
            await river_crud.upsert_reach(
                db,
                river_code=scene["river_code"],
                name=scene["name"],
                ba_name=scene["ba_name"],
                sub_basin=scene["sub_basin"],
                total_length_km=scene["total_length_km"],
                reach_type=scene["reach_type"],
            )

        existing_count = await db.scalar(select(func.count(RiverScenarioRecord.id))) or 0
        if existing_count == 0:
            # Seed baseline & stress dummy scenarios for Varuna (26130) and Ganga (7656)
            seeds = [
                (26130, "Varuna Baseline (Pre-Monsoon)", 36.0, 10.5, 310.0, 56.0, 26.0, 32.0, 28.0, 27.0, 15.0, 2.0, 450, 20.0, 5.0, 15.0),
                (26130, "Varuna Monsoon Flood Surge", 44.0, 12.0, 540.0, 72.0, 8.0, 48.0, 115.0, 24.5, 15.0, 2.0, 450, 20.0, 5.0, 15.0),
                (7656, "Ganga Varanasi Clean Target", 14.0, 2.0, 110.0, 14.0, 8.0, 6.0, 310.0, 25.5, 92.0, 22.0, 3600, 95.0, 30.0, 90.0),
            ]
            for (code, sname, sew, ind, agri, waste, ext, sand, flow, temp, stp, wet, trees, cetp, eflow, boom) in seeds:
                reach = await db.scalar(select(RiverReachRecord).where(RiverReachRecord.river_code == code))
                p = RiverPressuresSchema(
                    sewage=sew, industrial=ind, agriRunoff=agri, solidWaste=waste,
                    extraction=ext, sandMining=sand, monsoonFlow=flow, thermal=temp,
                )
                r = RiverRestorationSchema(
                    stpPct=stp, wetlandsHa=wet, riparianTrees=trees, cetpPct=cetp, eFlowPct=eflow, trashBoomPct=boom,
                )
                sim = river_svc.simulate_hydrology(code, p, r)
                await river_crud.create_scenario(
                    db,
                    RiverScenarioRecord(
                        river_id=reach.id if reach else None,
                        river_code=code,
                        scenario_name=sname,
                        sewage_mld=sew,
                        industrial_mld=ind,
                        agri_runoff_kg_day=agri,
                        solid_waste_t_mo=waste,
                        extraction_pct=ext,
                        sand_mining_pct=sand,
                        monsoon_flow_m3s=flow,
                        thermal_c=temp,
                        stp_pct=stp,
                        wetlands_ha=wet,
                        riparian_trees=trees,
                        cetp_pct=cetp,
                        eflow_pct=eflow,
                        trash_boom_pct=boom,
                        wqi=sim["wqi"],
                        cpcb_class=sim["cpcb_class"],
                        do_mg_l=sim["do_mg_l"],
                        bod_mg_l=sim["bod_mg_l"],
                    ),
                )
    logger.info("Database seeded with %d featured river reaches.", len(featured))


if __name__ == "__main__":
    asyncio.run(seed_database())
