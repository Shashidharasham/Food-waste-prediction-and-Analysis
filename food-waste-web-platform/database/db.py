"""SQLAlchemy engine, ORM models, and database session helpers (India Edition, 20,160+ rows)."""

from __future__ import annotations

import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Generator

from sqlalchemy import Column, Float, Integer, String, create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DB_PATH = BASE_DIR / "database" / "food_waste_india.db"
SCHEMA_SQL_PATH = BASE_DIR / "database" / "schema.sql"


def get_database_url() -> str:
    """Resolve SQLite database URL from environment or default workspace path."""
    env_url = os.environ.get("FOOD_WASTE_DB_URL")
    if env_url:
        return env_url
    return f"sqlite:///{DEFAULT_DB_PATH.as_posix()}"


engine = create_engine(
    get_database_url(),
    connect_args={"check_same_thread": False},
    future=True,
)
SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
    future=True,
)


class Base(DeclarativeBase):
    """Declarative SQLAlchemy base class."""


class FoodWasteDatasetRow(Base):
    """Persisted 20,160-row Indian monthly food waste dataset stored in SQLite."""

    __tablename__ = "food_waste_records"

    id = Column(Integer, primary_key=True, autoincrement=True)
    date = Column(String(16), nullable=False)
    year = Column(Integer, nullable=False, index=True)
    month = Column(Integer, nullable=False)
    region = Column(String(64), nullable=False, index=True)
    urban_tier = Column(String(64), nullable=False)
    food_category = Column(String(64), nullable=False, index=True)
    supply_chain_stage = Column(String(64), nullable=False)
    cold_storage_capacity_mt = Column(Float, nullable=False)
    avg_temp_c = Column(Float, nullable=False)
    precipitation_mm = Column(Float, nullable=False)
    holiday_peak = Column(Integer, nullable=False)
    food_waste_tonnes = Column(Float, nullable=False)
    economic_loss_inr = Column(Float, nullable=False)
    co2_equivalent_tonnes = Column(Float, nullable=False)


class PredictionLog(Base):
    """Persisted record of each live ML food waste prediction (INR valuation)."""

    __tablename__ = "prediction_logs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    created_at = Column(
        String(32),
        nullable=False,
        default=lambda: datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    )
    region = Column(String(64), nullable=False, index=True)
    urban_tier = Column(String(64), nullable=False)
    food_category = Column(String(64), nullable=False)
    supply_chain_stage = Column(String(64), nullable=False)
    year = Column(Integer, nullable=False)
    month = Column(Integer, nullable=False)
    cold_storage_capacity_mt = Column(Float, nullable=False)
    avg_temp_c = Column(Float, nullable=False)
    precipitation_mm = Column(Float, nullable=False)
    holiday_peak = Column(Integer, nullable=False)
    prev_month_waste = Column(Float, nullable=False)
    cold_storage_deficit_ratio = Column(Float, nullable=False)
    predicted_waste_tonnes = Column(Float, nullable=False)
    predicted_economic_loss_inr = Column(Float, nullable=False)
    predicted_co2_tonnes = Column(Float, nullable=False)
    model_name = Column(String(64), nullable=False)

    def to_dict(self) -> dict:
        """Serialize ORM instance into a JSON-safe dictionary."""
        return {
            "id": self.id,
            "created_at": self.created_at,
            "region": self.region,
            "urban_tier": self.urban_tier,
            "food_category": self.food_category,
            "supply_chain_stage": self.supply_chain_stage,
            "year": self.year,
            "month": self.month,
            "cold_storage_capacity_mt": round(float(self.cold_storage_capacity_mt), 2),
            "avg_temp_c": round(float(self.avg_temp_c), 2),
            "precipitation_mm": round(float(self.precipitation_mm), 2),
            "holiday_peak": int(self.holiday_peak),
            "prev_month_waste": round(float(self.prev_month_waste), 2),
            "cold_storage_deficit_ratio": round(float(self.cold_storage_deficit_ratio), 4),
            "predicted_waste_tonnes": round(float(self.predicted_waste_tonnes), 2),
            "predicted_economic_loss_inr": round(float(self.predicted_economic_loss_inr), 2),
            "predicted_co2_tonnes": round(float(self.predicted_co2_tonnes), 2),
            "model_name": self.model_name,
        }


class SimulationScenario(Base):
    """Saved Indian policy intervention simulation scenario."""

    __tablename__ = "simulation_scenarios"

    id = Column(Integer, primary_key=True, autoincrement=True)
    created_at = Column(
        String(32),
        nullable=False,
        default=lambda: datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    )
    scenario_name = Column(String(120), nullable=False)
    region_filter = Column(String(64), nullable=False)
    category_filter = Column(String(64), nullable=False)
    cold_storage_expansion_pct = Column(Float, nullable=False)
    surplus_redistribution_pct = Column(Float, nullable=False)
    baseline_waste_tonnes = Column(Float, nullable=False)
    projected_waste_tonnes = Column(Float, nullable=False)
    food_saved_tonnes = Column(Float, nullable=False)
    economic_saved_inr = Column(Float, nullable=False)
    co2_saved_tonnes = Column(Float, nullable=False)

    def to_dict(self) -> dict:
        """Serialize simulation scenario to dictionary."""
        return {
            "id": self.id,
            "created_at": self.created_at,
            "scenario_name": self.scenario_name,
            "region_filter": self.region_filter,
            "category_filter": self.category_filter,
            "cold_storage_expansion_pct": round(float(self.cold_storage_expansion_pct), 1),
            "surplus_redistribution_pct": round(float(self.surplus_redistribution_pct), 1),
            "baseline_waste_tonnes": round(float(self.baseline_waste_tonnes), 2),
            "projected_waste_tonnes": round(float(self.projected_waste_tonnes), 2),
            "food_saved_tonnes": round(float(self.food_saved_tonnes), 2),
            "economic_saved_inr": round(float(self.economic_saved_inr), 2),
            "co2_saved_tonnes": round(float(self.co2_saved_tonnes), 2),
        }


class UploadedDatasetRecord(Base):
    """Audit summary for custom Indian CSV files analyzed through the platform."""

    __tablename__ = "uploaded_datasets"

    id = Column(Integer, primary_key=True, autoincrement=True)
    created_at = Column(
        String(32),
        nullable=False,
        default=lambda: datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    )
    filename = Column(String(180), nullable=False)
    row_count = Column(Integer, nullable=False)
    total_waste_tonnes = Column(Float, nullable=False)
    total_economic_loss_inr = Column(Float, nullable=False)
    total_co2_tonnes = Column(Float, nullable=False)
    top_region = Column(String(64), nullable=False)
    top_category = Column(String(64), nullable=False)

    def to_dict(self) -> dict:
        """Serialize uploaded dataset record to dictionary."""
        return {
            "id": self.id,
            "created_at": self.created_at,
            "filename": self.filename,
            "row_count": int(self.row_count),
            "total_waste_tonnes": round(float(self.total_waste_tonnes), 2),
            "total_economic_loss_inr": round(float(self.total_economic_loss_inr), 2),
            "total_co2_tonnes": round(float(self.total_co2_tonnes), 2),
            "top_region": self.top_region,
            "top_category": self.top_category,
        }


def init_db() -> None:
    """Initialize SQLite schema via schema.sql and SQLAlchemy metadata."""
    DEFAULT_DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    if SCHEMA_SQL_PATH.exists():
        sql_script = SCHEMA_SQL_PATH.read_text(encoding="utf-8")
        with engine.begin() as conn:
            for statement in sql_script.split(";"):
                cleaned = statement.strip()
                if cleaned:
                    conn.execute(text(cleaned))
    Base.metadata.create_all(bind=engine)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a scoped SQLAlchemy session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
