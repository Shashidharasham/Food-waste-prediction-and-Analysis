"""FastAPI web application serving Indian Food Waste Prediction & Analysis Platform (20,160 DB rows)."""

from __future__ import annotations

import csv
import io
import json
from pathlib import Path
from typing import Any, Dict, List

import joblib
import numpy as np
import pandas as pd
from fastapi import Depends, FastAPI, File, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, HTMLResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.charts import (
    build_category_loss_chart,
    build_holiday_spike_chart,
    build_regional_waste_chart,
    build_seasonal_climate_chart,
    build_shap_bar_chart,
    build_simulation_chart,
    build_uploaded_summary_chart,
    build_upstream_downstream_chart,
)
from app.schemas import (
    PredictionRequest,
    PredictionResponse,
    ShapContribution,
    SimulationRequest,
    SimulationResponse,
    UploadAnalysisResponse,
)
from database.db import (
    PredictionLog,
    SimulationScenario,
    UploadedDatasetRecord,
    engine as db_engine,
    get_db,
    init_db,
)
from dataset import (
    DATASET_COLUMNS,
    DATASET_CSV_PATH,
    load_indian_dataset,
    summarize_dataset,
)
from ml.data_generator import (
    CATEGORY_FACTORS,
    FOOD_CATEGORIES,
    RAW_DATA_PATH,
    REGIONS,
    SUPPLY_CHAIN_STAGES,
    URBAN_TIERS,
    compute_economic_and_co2,
    generate_food_waste_dataset,
)
from ml.preprocessing import build_single_inference_frame
from ml.simulator import simulate_policy_intervention
from ml.train_models import (
    BEST_MODEL_PATH,
    METRICS_PATH,
    SHAP_EXPLAINER_PATH,
    train_and_benchmark,
)

BASE_DIR = Path(__file__).resolve().parent.parent
TEMPLATES_DIR = BASE_DIR / "templates"
STATIC_DIR = BASE_DIR / "static"
MAX_UPLOAD_BYTES = 5 * 1024 * 1024

app = FastAPI(
    title="Food Waste Prediction & Analysis Platform (India Edition)",
    description="Python-first ML platform backed by 20,160 Indian SQLite food waste records.",
    version="2.0.0",
)

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
templates = Jinja2Templates(directory=str(TEMPLATES_DIR))

_STATE: Dict[str, Any] = {
    "dataset": None,
    "model_bundle": None,
    "shap_bundle": None,
    "benchmarks": None,
}


def _clean_feature_label(raw_name: str) -> str:
    """Convert transformed ColumnTransformer feature name to human-readable label."""
    replacements = {
        "region_": "State/Region: ",
        "urban_tier_": "Tier: ",
        "food_category_": "Category: ",
        "supply_chain_stage_": "Stage: ",
        "prev_month_waste": "Previous Month Waste",
        "cold_storage_deficit_ratio": "Cold-Storage Deficit Ratio",
        "cold_storage_capacity_mt": "Cold-Storage Capacity (MT)",
        "avg_temp_c": "Average Temperature (C)",
        "precipitation_mm": "Monsoon Rainfall (mm)",
        "holiday_peak": "Festival / Wedding Peak",
        "month_sin": "Seasonal Cycle (sin)",
        "month_cos": "Seasonal Cycle (cos)",
        "year": "Calendar Year",
    }
    for prefix, readable in replacements.items():
        if raw_name == prefix:
            return readable
        if raw_name.startswith(prefix):
            return readable + raw_name[len(prefix):]
    return raw_name.replace("_", " ").title()


def _sanitize_csv_cell(value: Any) -> Any:
    """Neutralize spreadsheet formula injection characters in CSV exports."""
    if isinstance(value, str) and value and value[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{value}"
    return value


def ensure_artifacts_loaded() -> None:
    """Ensure SQLite tables (20,160 Indian records), trained pipeline, and SHAP explainer are ready."""
    init_db()
    if _STATE["dataset"] is None:
        try:
            loaded = pd.read_sql_table("food_waste_records", db_engine)
            if len(loaded) < 20000:
                loaded = generate_food_waste_dataset(
                    output_path=RAW_DATA_PATH, save_to_sqlite=True
                )
        except Exception:
            loaded = generate_food_waste_dataset(
                output_path=RAW_DATA_PATH, save_to_sqlite=True
            )
        _STATE["dataset"] = loaded

    if _STATE["model_bundle"] is None or _STATE["shap_bundle"] is None:
        if not BEST_MODEL_PATH.exists() or not SHAP_EXPLAINER_PATH.exists():
            train_and_benchmark()
        _STATE["model_bundle"] = joblib.load(BEST_MODEL_PATH)
        _STATE["shap_bundle"] = joblib.load(SHAP_EXPLAINER_PATH)

    if _STATE["benchmarks"] is None and METRICS_PATH.exists():
        _STATE["benchmarks"] = json.loads(METRICS_PATH.read_text(encoding="utf-8"))


@app.on_event("startup")
def startup_event() -> None:
    """Bootstrap SQLite dataset and ML artifacts on server startup."""
    ensure_artifacts_loaded()


def get_dataset() -> pd.DataFrame:
    """Return cached 20,160-row Indian dataset loaded from SQLite."""
    ensure_artifacts_loaded()
    return _STATE["dataset"]


@app.get("/", response_class=HTMLResponse)
def dashboard_page(request: Request) -> HTMLResponse:
    """Render overview dashboard with Indian KPIs (INR Crores) and Plotly charts."""
    df = get_dataset()
    benchmarks = _STATE.get("benchmarks") or {"best_model": "LightGBM", "benchmarks": []}

    kpis = {
        "total_waste_tonnes": round(float(df["food_waste_tonnes"].sum()), 1),
        "total_economic_loss_inr": round(float(df["economic_loss_inr"].sum()), 0),
        "total_co2_tonnes": round(float(df["co2_equivalent_tonnes"].sum()), 1),
        "record_count": int(len(df)),
        "best_model": benchmarks.get("best_model", "LightGBM"),
    }

    return templates.TemplateResponse(
        request=request,
        name="dashboard.html",
        context={
            "active_page": "dashboard",
            "page_title": "India Overview Dashboard",
            "kpis": kpis,
            "benchmarks": benchmarks.get("benchmarks", []),
            "regional_chart_json": json.dumps(build_regional_waste_chart(df)),
            "category_chart_json": json.dumps(build_category_loss_chart(df)),
        },
    )


@app.get("/dataset", response_class=HTMLResponse)
def dataset_page(request: Request) -> HTMLResponse:
    """Render dedicated Dataset explorer block for indian_state_food_waste_20000.csv."""
    df = load_indian_dataset()
    summary = summarize_dataset(df)
    preview_rows = df.head(100).to_dict(orient="records")
    return templates.TemplateResponse(
        request=request,
        name="dataset.html",
        context={
            "active_page": "dataset",
            "page_title": "Dataset (20,000 Rows)",
            "summary": summary,
            "preview_rows": preview_rows,
        },
    )


@app.get("/api/dataset")
def api_dataset(
    page: int = 1,
    limit: int = 25,
    state: str = "All",
    region: str = "All",
    food_category: str = "All",
) -> Dict[str, Any]:
    """Return paginated records and schema from indian_state_food_waste_20000.csv."""
    df = load_indian_dataset()
    filtered = df
    if state != "All":
        filtered = filtered[filtered["state"] == state]
    if region != "All":
        filtered = filtered[filtered["region"] == region]
    if food_category != "All":
        filtered = filtered[filtered["food_category"] == food_category]

    safe_limit = min(max(limit, 10), 100)
    total_filtered = int(len(filtered))
    total_pages = max(1, (total_filtered + safe_limit - 1) // safe_limit)
    safe_page = min(max(page, 1), total_pages)
    start = (safe_page - 1) * safe_limit
    page_df = filtered.iloc[start : start + safe_limit]

    return {
        "summary": summarize_dataset(df),
        "schema": DATASET_COLUMNS,
        "pagination": {
            "page": safe_page,
            "limit": safe_limit,
            "total_filtered": total_filtered,
            "total_pages": total_pages,
        },
        "rows": page_df.to_dict(orient="records"),
    }


@app.get("/api/dataset/download")
def api_dataset_download() -> FileResponse:
    """Download the raw 20,000-row Indian state food waste CSV dataset."""
    if not DATASET_CSV_PATH.exists():
        raise HTTPException(status_code=404, detail="Dataset CSV file not found.")
    return FileResponse(
        path=DATASET_CSV_PATH,
        media_type="text/csv",
        filename="indian_state_food_waste_20000.csv",
    )


@app.get("/analytics", response_class=HTMLResponse)
def analytics_page(
    request: Request,
    db: Session = Depends(get_db),
) -> HTMLResponse:
    """Render exploratory analytics page with Indian monsoon & festival charts."""
    df = get_dataset()
    recent_uploads = (
        db.query(UploadedDatasetRecord)
        .order_by(desc(UploadedDatasetRecord.id))
        .limit(8)
        .all()
    )

    temp_corr = round(float(df["avg_temp_c"].corr(df["food_waste_tonnes"])), 3)
    precip_corr = round(float(df["precipitation_mm"].corr(df["food_waste_tonnes"])), 3)
    holiday_avg = float(df[df["holiday_peak"] == 1]["food_waste_tonnes"].mean())
    normal_avg = float(df[df["holiday_peak"] == 0]["food_waste_tonnes"].mean())
    holiday_lift_pct = round(((holiday_avg - normal_avg) / max(normal_avg, 1e-6)) * 100.0, 1)

    return templates.TemplateResponse(
        request=request,
        name="analytics.html",
        context={
            "active_page": "analytics",
            "page_title": "Indian Exploratory Trends",
            "stats": {
                "temp_corr": temp_corr,
                "precip_corr": precip_corr,
                "holiday_lift_pct": holiday_lift_pct,
            },
            "upstream_chart_json": json.dumps(build_upstream_downstream_chart(df)),
            "climate_chart_json": json.dumps(build_seasonal_climate_chart(df)),
            "holiday_chart_json": json.dumps(build_holiday_spike_chart(df)),
            "recent_uploads": [row.to_dict() for row in recent_uploads],
        },
    )


@app.get("/predict", response_class=HTMLResponse)
def predict_page(request: Request) -> HTMLResponse:
    """Render interactive live ML waste prediction form and SHAP viewer."""
    ensure_artifacts_loaded()
    model_name = _STATE["model_bundle"]["model_name"]
    return templates.TemplateResponse(
        request=request,
        name="predict.html",
        context={
            "active_page": "predict",
            "page_title": "Live Waste Predictor (India)",
            "model_name": model_name,
            "regions": REGIONS,
            "urban_tiers": URBAN_TIERS,
            "food_categories": FOOD_CATEGORIES,
            "supply_chain_stages": SUPPLY_CHAIN_STAGES,
        },
    )


@app.get("/simulator", response_class=HTMLResponse)
def simulator_page(
    request: Request,
    db: Session = Depends(get_db),
) -> HTMLResponse:
    """Render policy intervention simulator with live sliders and saved scenarios."""
    df = get_dataset()
    initial_sim = simulate_policy_intervention(
        df=df,
        cold_storage_expansion_pct=25.0,
        surplus_redistribution_pct=20.0,
    )
    saved_scenarios = (
        db.query(SimulationScenario)
        .order_by(desc(SimulationScenario.id))
        .limit(10)
        .all()
    )

    return templates.TemplateResponse(
        request=request,
        name="simulator.html",
        context={
            "active_page": "simulator",
            "page_title": "India Policy Intervention Simulator",
            "regions": ["All States & Regions"] + REGIONS,
            "food_categories": ["All Categories"] + FOOD_CATEGORIES,
            "initial_sim": initial_sim,
            "initial_chart_json": json.dumps(
                build_simulation_chart(initial_sim["stage_breakdown"])
            ),
            "saved_scenarios": [row.to_dict() for row in saved_scenarios],
        },
    )


@app.get("/history", response_class=HTMLResponse)
def history_page(
    request: Request,
    db: Session = Depends(get_db),
) -> HTMLResponse:
    """Render prediction log table queried from SQLite with CSV export link."""
    records = (
        db.query(PredictionLog)
        .order_by(desc(PredictionLog.id))
        .limit(200)
        .all()
    )
    return templates.TemplateResponse(
        request=request,
        name="history.html",
        context={
            "active_page": "history",
            "page_title": "Prediction History",
            "records": [row.to_dict() for row in records],
            "regions": REGIONS,
        },
    )


@app.post("/api/predict", response_model=PredictionResponse)
def api_predict(
    payload: PredictionRequest,
    db: Session = Depends(get_db),
) -> PredictionResponse:
    """Run saved ML pipeline, compute SHAP contributions, and persist log in SQLite."""
    ensure_artifacts_loaded()
    model_bundle = _STATE["model_bundle"]
    shap_bundle = _STATE["shap_bundle"]

    input_df = build_single_inference_frame(payload.model_dump())
    pipeline = model_bundle["pipeline"]
    model_name = model_bundle["model_name"]

    predicted_waste = max(1.0, float(pipeline.predict(input_df)[0]))
    economic_loss_inr, co2_tonnes = compute_economic_and_co2(
        payload.food_category, predicted_waste
    )
    deficit_ratio = float(input_df["cold_storage_deficit_ratio"].iloc[0])

    transformed = shap_bundle["preprocessor"].transform(input_df)
    shap_values_raw = shap_bundle["explainer"].shap_values(transformed)
    shap_vector = np.asarray(shap_values_raw).reshape(-1)
    expected_val = shap_bundle["explainer"].expected_value
    base_value = float(np.asarray(expected_val).reshape(-1)[0])

    feature_names: List[str] = shap_bundle["feature_names"]
    paired = [
        {"feature": _clean_feature_label(name), "shap_value": round(float(val), 3)}
        for name, val in zip(feature_names, shap_vector)
    ]
    paired.sort(key=lambda item: abs(item["shap_value"]), reverse=True)
    top_contributions = paired[:8]

    log_entry = PredictionLog(
        region=payload.region,
        urban_tier=payload.urban_tier,
        food_category=payload.food_category,
        supply_chain_stage=payload.supply_chain_stage,
        year=payload.year,
        month=payload.month,
        cold_storage_capacity_mt=payload.cold_storage_capacity_mt,
        avg_temp_c=payload.avg_temp_c,
        precipitation_mm=payload.precipitation_mm,
        holiday_peak=payload.holiday_peak,
        prev_month_waste=payload.prev_month_waste,
        cold_storage_deficit_ratio=deficit_ratio,
        predicted_waste_tonnes=round(predicted_waste, 2),
        predicted_economic_loss_inr=economic_loss_inr,
        predicted_co2_tonnes=co2_tonnes,
        model_name=model_name,
    )
    db.add(log_entry)
    db.commit()
    db.refresh(log_entry)

    return PredictionResponse(
        record_id=int(log_entry.id),
        model_name=model_name,
        predicted_waste_tonnes=round(predicted_waste, 2),
        predicted_economic_loss_inr=economic_loss_inr,
        predicted_co2_tonnes=co2_tonnes,
        cold_storage_deficit_ratio=round(deficit_ratio, 4),
        base_value=round(base_value, 2),
        shap_contributions=[ShapContribution(**item) for item in top_contributions],
        shap_chart=build_shap_bar_chart(top_contributions),
    )


@app.post("/api/simulate", response_model=SimulationResponse)
def api_simulate(
    payload: SimulationRequest,
    db: Session = Depends(get_db),
) -> SimulationResponse:
    """Compute projected food, INR, and CO2 savings for policy intervention sliders."""
    df = get_dataset()
    result = simulate_policy_intervention(
        df=df,
        cold_storage_expansion_pct=payload.cold_storage_expansion_pct,
        surplus_redistribution_pct=payload.surplus_redistribution_pct,
        region_filter=payload.region_filter,
        category_filter=payload.category_filter,
    )

    saved_id = None
    if payload.save_scenario:
        scenario_name = (
            payload.scenario_name.strip()
            if payload.scenario_name and payload.scenario_name.strip()
            else (
                f"PMKSY Cold +{result['cold_storage_expansion_pct']}% / "
                f"Redist +{result['surplus_redistribution_pct']}%"
            )
        )
        record = SimulationScenario(
            scenario_name=scenario_name,
            region_filter=str(result["region_filter"]),
            category_filter=str(result["category_filter"]),
            cold_storage_expansion_pct=float(result["cold_storage_expansion_pct"]),
            surplus_redistribution_pct=float(result["surplus_redistribution_pct"]),
            baseline_waste_tonnes=float(result["baseline_waste_tonnes"]),
            projected_waste_tonnes=float(result["projected_waste_tonnes"]),
            food_saved_tonnes=float(result["food_saved_tonnes"]),
            economic_saved_inr=float(result["economic_saved_inr"]),
            co2_saved_tonnes=float(result["co2_saved_tonnes"]),
        )
        db.add(record)
        db.commit()
        db.refresh(record)
        saved_id = int(record.id)

    return SimulationResponse(
        **result,
        comparison_chart=build_simulation_chart(result["stage_breakdown"]),
        saved_scenario_id=saved_id,
    )


@app.post("/api/upload", response_model=UploadAnalysisResponse)
async def api_upload_csv(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> UploadAnalysisResponse:
    """Analyze a custom uploaded Indian CSV file and log aggregate results to SQLite."""
    filename = Path(file.filename or "uploaded.csv").name
    if not filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only .csv files are supported.")

    raw_bytes = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="CSV file exceeds 5 MB upload limit.")

    try:
        uploaded_df = pd.read_csv(io.BytesIO(raw_bytes))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Unable to parse CSV file: {exc}") from exc

    required = {"region", "food_category", "food_waste_tonnes"}
    missing = required.difference(uploaded_df.columns)
    if missing:
        raise HTTPException(
            status_code=422,
            detail=f"CSV missing required columns: {', '.join(sorted(missing))}",
        )

    uploaded_df["food_waste_tonnes"] = pd.to_numeric(
        uploaded_df["food_waste_tonnes"], errors="coerce"
    )
    uploaded_df = uploaded_df.dropna(subset=["region", "food_category", "food_waste_tonnes"])
    if uploaded_df.empty:
        raise HTTPException(status_code=422, detail="No valid numeric food waste rows found.")

    if "economic_loss_inr" not in uploaded_df.columns:
        uploaded_df["economic_loss_inr"] = [
            float(w) * CATEGORY_FACTORS.get(str(c), (160.0, 55000.0, 2.2, 1.0))[1]
            for c, w in zip(uploaded_df["food_category"], uploaded_df["food_waste_tonnes"])
        ]
    if "co2_equivalent_tonnes" not in uploaded_df.columns:
        uploaded_df["co2_equivalent_tonnes"] = [
            float(w) * CATEGORY_FACTORS.get(str(c), (160.0, 55000.0, 2.2, 1.0))[2]
            for c, w in zip(uploaded_df["food_category"], uploaded_df["food_waste_tonnes"])
        ]

    total_waste = round(float(uploaded_df["food_waste_tonnes"].sum()), 2)
    total_inr = round(float(uploaded_df["economic_loss_inr"].sum()), 2)
    total_co2 = round(float(uploaded_df["co2_equivalent_tonnes"].sum()), 2)
    top_region = str(uploaded_df.groupby("region")["food_waste_tonnes"].sum().idxmax())
    top_category = str(
        uploaded_df.groupby("food_category")["food_waste_tonnes"].sum().idxmax()
    )

    record = UploadedDatasetRecord(
        filename=filename,
        row_count=int(len(uploaded_df)),
        total_waste_tonnes=total_waste,
        total_economic_loss_inr=total_inr,
        total_co2_tonnes=total_co2,
        top_region=top_region,
        top_category=top_category,
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    return UploadAnalysisResponse(
        upload_id=int(record.id),
        filename=filename,
        row_count=int(len(uploaded_df)),
        total_waste_tonnes=total_waste,
        total_economic_loss_inr=total_inr,
        total_co2_tonnes=total_co2,
        top_region=top_region,
        top_category=top_category,
        chart=build_uploaded_summary_chart(uploaded_df),
    )


@app.get("/api/export")
def api_export_history(db: Session = Depends(get_db)) -> StreamingResponse:
    """Export all saved SQLite prediction logs as a downloadable CSV file."""
    records = db.query(PredictionLog).order_by(desc(PredictionLog.id)).all()
    fieldnames = [
        "id",
        "created_at",
        "region",
        "urban_tier",
        "food_category",
        "supply_chain_stage",
        "year",
        "month",
        "cold_storage_capacity_mt",
        "avg_temp_c",
        "precipitation_mm",
        "holiday_peak",
        "prev_month_waste",
        "cold_storage_deficit_ratio",
        "predicted_waste_tonnes",
        "predicted_economic_loss_inr",
        "predicted_co2_tonnes",
        "model_name",
    ]

    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=fieldnames)
    writer.writeheader()
    for row in records:
        safe_row = {key: _sanitize_csv_cell(val) for key, val in row.to_dict().items()}
        writer.writerow(safe_row)

    buffer.seek(0)
    return StreamingResponse(
        iter([buffer.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": "attachment; filename=india_food_waste_predictions.csv"
        },
    )
