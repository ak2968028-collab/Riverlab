from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database.models.river import RiverReachRecord, RiverScenarioRecord


class RiverCrud:

    async def get_reach_by_code(self, db: AsyncSession, river_code: int) -> RiverReachRecord | None:
        return await db.scalar(select(RiverReachRecord).where(RiverReachRecord.river_code == river_code))

    async def upsert_reach(
        self,
        db: AsyncSession,
        *,
        river_code: int,
        name: str,
        ba_name: str,
        sub_basin: str,
        total_length_km: float,
        reach_type: str,
    ) -> RiverReachRecord:
        existing = await self.get_reach_by_code(db, river_code)
        if existing:
            existing.name = name
            existing.ba_name = ba_name
            existing.sub_basin = sub_basin or None
            existing.total_length_km = total_length_km
            existing.reach_type = reach_type
            return existing

        row = RiverReachRecord(
            river_code=river_code,
            name=name,
            ba_name=ba_name,
            sub_basin=sub_basin or None,
            total_length_km=total_length_km,
            reach_type=reach_type,
        )
        db.add(row)
        await db.flush()
        return row

    async def list_scenarios(
        self, db: AsyncSession, river_code: int | None = None, limit: int = 50
    ) -> list[RiverScenarioRecord]:
        stmt = select(RiverScenarioRecord).order_by(RiverScenarioRecord.id.desc()).limit(limit)
        if river_code is not None:
            stmt = (
                select(RiverScenarioRecord)
                .where(RiverScenarioRecord.river_code == river_code)
                .order_by(RiverScenarioRecord.id.desc())
                .limit(limit)
            )
        res = await db.scalars(stmt)
        return list(res.all())

    async def create_scenario(self, db: AsyncSession, row: RiverScenarioRecord) -> RiverScenarioRecord:
        db.add(row)
        await db.flush()
        await db.refresh(row)
        return row


river_crud = RiverCrud()
