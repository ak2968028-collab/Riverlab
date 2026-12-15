from typing import Optional

from geoalchemy2 import Geometry
from sqlalchemy import Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.models.base import Base


class RiverReachRecord(Base):
    """Cached river metadata & PostGIS geometry imported/synced from River_india/River.shp."""
    __tablename__ = "river_reaches"

    river_code: Mapped[int] = mapped_column(Integer, unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    ba_name: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    sub_basin: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    total_length_km: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    reach_type: Mapped[str] = mapped_column(String(64), nullable=False, default="Tributary")
    geom: Mapped[Optional[bytes]] = mapped_column(Geometry(geometry_type="GEOMETRY", srid=4326), nullable=True)

    scenarios: Mapped[list["RiverScenarioRecord"]] = relationship(
        back_populates="river", cascade="all, delete-orphan"
    )


class RiverScenarioRecord(Base):
    """Saved what-if hydrology & restoration scenarios for a river reach."""
    __tablename__ = "river_scenarios"

    river_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("river_reaches.id", ondelete="CASCADE"), nullable=True, index=True
    )
    river_code: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    scenario_name: Mapped[str] = mapped_column(String(120), nullable=False)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Pressures
    sewage_mld: Mapped[float] = mapped_column(Float, nullable=False, default=30.0)
    industrial_mld: Mapped[float] = mapped_column(Float, nullable=False, default=8.0)
    agri_runoff_kg_day: Mapped[float] = mapped_column(Float, nullable=False, default=260.0)
    solid_waste_t_mo: Mapped[float] = mapped_column(Float, nullable=False, default=45.0)
    extraction_pct: Mapped[float] = mapped_column(Float, nullable=False, default=25.0)
    sand_mining_pct: Mapped[float] = mapped_column(Float, nullable=False, default=20.0)
    monsoon_flow_m3s: Mapped[float] = mapped_column(Float, nullable=False, default=28.0)
    thermal_c: Mapped[float] = mapped_column(Float, nullable=False, default=27.0)

    # Restoration
    stp_pct: Mapped[float] = mapped_column(Float, nullable=False, default=15.0)
    wetlands_ha: Mapped[float] = mapped_column(Float, nullable=False, default=2.0)
    riparian_trees: Mapped[int] = mapped_column(Integer, nullable=False, default=450)
    cetp_pct: Mapped[float] = mapped_column(Float, nullable=False, default=20.0)
    eflow_pct: Mapped[float] = mapped_column(Float, nullable=False, default=5.0)
    trash_boom_pct: Mapped[float] = mapped_column(Float, nullable=False, default=15.0)

    # Summary outputs
    wqi: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    cpcb_class: Mapped[Optional[str]] = mapped_column(String(24), nullable=True)
    do_mg_l: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    bod_mg_l: Mapped[Optional[float]] = mapped_column(Float, nullable=True)

    river: Mapped[Optional["RiverReachRecord"]] = relationship(back_populates="scenarios")
