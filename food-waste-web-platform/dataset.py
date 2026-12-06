"""Dedicated dataset module for loading and querying indian_state_food_waste_20000.csv."""

from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Any, Dict, List

import pandas as pd

BASE_DIR = Path(__file__).resolve().parent
DATASET_CSV_PATH = BASE_DIR / "dataset" / "indian_state_food_waste_20000.csv"
DB_PATH = BASE_DIR / "database" / "food_waste_india_20000.db"

DATASET_COLUMNS: List[Dict[str, str]] = [
    {"name": "record_id", "type": "string", "unit": "ID", "description": "Unique identifier (IND-FW-00001..IND-FW-20000)"},
    {"name": "date", "type": "string", "unit": "YYYY-MM-DD", "description": "Monthly observation date"},
    {"name": "year", "type": "integer", "unit": "Year", "description": "Calendar year (2020-2026)"},
    {"name": "month", "type": "integer", "unit": "1-12", "description": "Calendar month"},
    {"name": "season", "type": "string", "unit": "Category", "description": "Indian season (Winter, Summer, Monsoon, Post-Monsoon)"},
    {"name": "state", "type": "string", "unit": "State", "description": "Indian state (28 states)"},
    {"name": "region", "type": "string", "unit": "Zone", "description": "Geographic zone (North, South, East, West, Central, Northeast)"},
    {"name": "district_tier", "type": "string", "unit": "Tier", "description": "Tier 1 Metro, Tier 2 Urban, Tier 3 / Rural"},
    {"name": "population_lakhs", "type": "float", "unit": "Lakhs", "description": "Catchment population in lakhs"},
    {"name": "urbanization_pct", "type": "float", "unit": "%", "description": "Urban share percentage"},
    {"name": "per_capita_income_inr", "type": "float", "unit": "INR/yr", "description": "Per-capita annual income (INR)"},
    {"name": "food_category", "type": "string", "unit": "Category", "description": "Food commodity group (7 categories)"},
    {"name": "supply_chain_stage", "type": "string", "unit": "Stage", "description": "Supply-chain stage (5 stages)"},
    {"name": "waste_type", "type": "string", "unit": "Class", "description": "Upstream Food Loss vs. Downstream Food Waste"},
    {"name": "cold_storage_capacity_mt", "type": "float", "unit": "MT", "description": "Cold-storage capacity in metric tonnes"},
    {"name": "cold_storage_deficit_pct", "type": "float", "unit": "%", "description": "Cold-chain deficit percentage"},
    {"name": "avg_transit_hours", "type": "float", "unit": "Hours", "description": "Average transit duration in hours"},
    {"name": "avg_temp_c", "type": "float", "unit": "C", "description": "Monthly average temperature"},
    {"name": "rainfall_mm", "type": "float", "unit": "mm", "description": "Monthly rainfall in millimeters"},
    {"name": "festival_wedding_peak", "type": "binary", "unit": "0/1", "description": "Festival or wedding peak month indicator"},
    {"name": "total_food_handled_tonnes", "type": "float", "unit": "Tonnes", "description": "Total food handled in metric tonnes"},
    {"name": "waste_percentage", "type": "float", "unit": "%", "description": "Waste share percentage"},
    {"name": "food_waste_tonnes", "type": "float", "unit": "Tonnes", "description": "Target: food waste volume in tonnes"},
    {"name": "economic_loss_inr_lakhs", "type": "float", "unit": "INR Lakhs", "description": "Target: direct financial loss in INR Lakhs"},
    {"name": "co2_equivalent_tonnes", "type": "float", "unit": "tCO2e", "description": "Target: lifecycle CO2 equivalent emissions"},
]


def load_indian_dataset(csv_path: Path = DATASET_CSV_PATH) -> pd.DataFrame:
    """Load the user-provided 20,000-row Indian state food waste CSV."""
    if not csv_path.exists():
        raise FileNotFoundError(f"Dataset CSV not found at {csv_path}")
    df = pd.read_csv(csv_path)
    df["economic_loss_inr"] = (df["economic_loss_inr_lakhs"] * 100_000.0).round(2)
    return df


def sync_dataset_to_sqlite(
    csv_path: Path = DATASET_CSV_PATH,
    db_path: Path = DB_PATH,
) -> int:
    """Persist all 20,000 dataset rows into the SQLite food_waste_records table."""
    df = load_indian_dataset(csv_path)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(db_path) as conn:
        df.drop(columns=["economic_loss_inr"], errors="ignore").to_sql(
            "food_waste_records",
            conn,
            if_exists="replace",
            index=False,
            chunksize=2000,
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_fwr_state ON food_waste_records (state)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_fwr_region ON food_waste_records (region)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_fwr_year ON food_waste_records (year)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_fwr_category ON food_waste_records (food_category)")
        conn.commit()
    return int(len(df))


def summarize_dataset(df: pd.DataFrame) -> Dict[str, Any]:
    """Compute summary KPIs for the dedicated Dataset page."""
    return {
        "filename": DATASET_CSV_PATH.name,
        "total_records": int(len(df)),
        "column_count": len(DATASET_COLUMNS),
        "state_count": int(df["state"].nunique()),
        "region_count": int(df["region"].nunique()),
        "category_count": int(df["food_category"].nunique()),
        "stage_count": int(df["supply_chain_stage"].nunique()),
        "year_range": f"{int(df['year'].min())}-{int(df['year'].max())}",
        "total_waste_tonnes": round(float(df["food_waste_tonnes"].sum()), 2),
        "total_economic_loss_inr_lakhs": round(float(df["economic_loss_inr_lakhs"].sum()), 2),
        "total_co2_tonnes": round(float(df["co2_equivalent_tonnes"].sum()), 2),
        "avg_waste_percentage": round(float(df["waste_percentage"].mean()), 2),
        "avg_cold_storage_deficit_pct": round(float(df["cold_storage_deficit_pct"].mean()), 2),
    }
