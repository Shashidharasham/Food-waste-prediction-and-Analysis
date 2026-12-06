"""Pytest integration and ML verification suite (India Edition, 20,160 SQLite records)."""

from __future__ import annotations

import io
from pathlib import Path

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.main import app, ensure_artifacts_loaded
from database.db import PredictionLog, SessionLocal, engine as db_engine
from ml.data_generator import RAW_DATA_PATH, generate_food_waste_dataset
from ml.preprocessing import chronological_train_test_split
from ml.simulator import simulate_policy_intervention

client = TestClient(app)


@pytest.fixture(scope="session", autouse=True)
def bootstrap_ml_platform() -> None:
    """Ensure 20,160-row Indian dataset, trained pipeline, and SQLite DB exist before tests."""
    ensure_artifacts_loaded()


def test_indian_dataset_integrity_in_sqlite() -> None:
    """Verify 20,160 Indian monthly records exist in SQLite and CSV with valid bounds."""
    assert Path(RAW_DATA_PATH).exists()
    db_df = pd.read_sql_table("food_waste_records", db_engine)
    assert len(db_df) >= 20000
    assert db_df["year"].min() == 2020
    assert db_df["year"].max() == 2026
    assert "Maharashtra" in set(db_df["region"])
    assert (db_df["food_waste_tonnes"] > 0).all()
    assert (db_df["economic_loss_inr"] > 0).all()
    assert (db_df["co2_equivalent_tonnes"] > 0).all()

    train_df, test_df = chronological_train_test_split(db_df, save_parquet=False)
    assert train_df["year"].max() == 2024
    assert test_df["year"].min() == 2025
    assert "prev_month_waste" in train_df.columns
    assert "cold_storage_deficit_ratio" in train_df.columns


@pytest.mark.parametrize(
    "route",
    ["/", "/analytics", "/predict", "/simulator", "/history"],
)
def test_html_routes_return_200(route: str) -> None:
    """Verify every HTML page route renders with HTTP 200."""
    response = client.get(route)
    assert response.status_code == 200
    assert "Food Waste" in response.text


def test_prediction_api_and_sqlite_logging() -> None:
    """Verify POST /api/predict returns valid waste/INR/CO2/SHAP and logs to SQLite."""
    payload = {
        "region": "Maharashtra",
        "urban_tier": "Tier 2 & Tier 3 Cities",
        "food_category": "Fruits & Vegetables",
        "supply_chain_stage": "Farmgate & Post-Harvest",
        "year": 2026,
        "month": 7,
        "cold_storage_capacity_mt": 260.0,
        "avg_temp_c": 30.8,
        "precipitation_mm": 245.0,
        "holiday_peak": 0,
        "prev_month_waste": 540.0,
    }
    response = client.post("/api/predict", json=payload)
    assert response.status_code == 200
    body = response.json()

    assert body["record_id"] > 0
    assert 10.0 <= body["predicted_waste_tonnes"] <= 15000.0
    assert body["predicted_economic_loss_inr"] > 0
    assert body["predicted_co2_tonnes"] > 0
    assert 0.0 <= body["cold_storage_deficit_ratio"] <= 1.0
    assert len(body["shap_contributions"]) > 0
    assert "data" in body["shap_chart"]

    with SessionLocal() as db:
        saved = db.get(PredictionLog, body["record_id"])
        assert saved is not None
        assert saved.region == "Maharashtra"


def test_simulator_api_reduces_waste() -> None:
    """Verify POST /api/simulate yields positive food, INR, and CO2 reductions."""
    response = client.post(
        "/api/simulate",
        json={
            "cold_storage_expansion_pct": 40.0,
            "surplus_redistribution_pct": 30.0,
            "region_filter": "All States & Regions",
            "category_filter": "All Categories",
            "save_scenario": True,
            "scenario_name": "Pytest PMKSY Scenario",
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["baseline_waste_tonnes"] > body["projected_waste_tonnes"]
    assert body["food_saved_tonnes"] > 0
    assert body["economic_saved_inr"] > 0
    assert body["co2_saved_tonnes"] > 0
    assert body["saved_scenario_id"] is not None


def test_csv_upload_and_export_endpoints() -> None:
    """Verify POST /api/upload parses custom Indian CSV and GET /api/export streams CSV."""
    sample_csv = (
        "region,food_category,food_waste_tonnes\n"
        "Maharashtra,Fruits & Vegetables,420.5\n"
        "Gujarat,Dairy & Milk Products,215.0\n"
    )
    upload_resp = client.post(
        "/api/upload",
        files={"file": ("india_custom.csv", io.BytesIO(sample_csv.encode("utf-8")), "text/csv")},
    )
    assert upload_resp.status_code == 200
    upload_data = upload_resp.json()
    assert upload_data["row_count"] == 2
    assert upload_data["total_waste_tonnes"] == pytest.approx(635.5, rel=1e-3)

    export_resp = client.get("/api/export")
    assert export_resp.status_code == 200
    assert "text/csv" in export_resp.headers["content-type"]
    assert "predicted_economic_loss_inr" in export_resp.text


def test_simulator_pure_function_zero_intervention() -> None:
    """Zero sliders must produce zero savings."""
    df = generate_food_waste_dataset(output_path=None, save_to_sqlite=False)
    result = simulate_policy_intervention(df, 0.0, 0.0)
    assert result["food_saved_tonnes"] == 0.0
    assert result["reduction_pct"] == 0.0
