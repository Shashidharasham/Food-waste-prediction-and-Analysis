"""Model training, chronological benchmarking, and SHAP explainer persistence."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict

import joblib
import numpy as np
import pandas as pd
import shap
from lightgbm import LGBMRegressor
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error
from sklearn.pipeline import Pipeline
from xgboost import XGBRegressor

from ml.data_generator import RAW_DATA_PATH, generate_food_waste_dataset
from ml.preprocessing import (
    FEATURE_COLUMNS,
    TARGET_COLUMN,
    build_preprocessor,
    chronological_train_test_split,
)

BASE_DIR = Path(__file__).resolve().parent.parent
MODELS_DIR = BASE_DIR / "models"
BEST_MODEL_PATH = MODELS_DIR / "best_food_waste_pipeline.joblib"
SHAP_EXPLAINER_PATH = MODELS_DIR / "shap_explainer.joblib"
METRICS_PATH = MODELS_DIR / "model_benchmarks.json"


def _candidate_models() -> Dict[str, Any]:
    """Instantiate benchmark regression models."""
    return {
        "Linear Regression": LinearRegression(),
        "Random Forest": RandomForestRegressor(
            n_estimators=180,
            max_depth=14,
            min_samples_leaf=3,
            random_state=42,
            n_jobs=-1,
        ),
        "XGBoost": XGBRegressor(
            n_estimators=260,
            max_depth=6,
            learning_rate=0.06,
            subsample=0.85,
            colsample_bytree=0.85,
            random_state=42,
            objective="reg:squarederror",
            n_jobs=-1,
        ),
        "LightGBM": LGBMRegressor(
            n_estimators=260,
            max_depth=7,
            num_leaves=31,
            learning_rate=0.06,
            subsample=0.85,
            colsample_bytree=0.85,
            random_state=42,
            verbose=-1,
            n_jobs=-1,
        ),
    }


def train_and_benchmark(force_regenerate: bool = False) -> Dict[str, Any]:
    """Train all candidate models, select lowest-RMSE pipeline, and save SHAP."""
    if force_regenerate or not RAW_DATA_PATH.exists():
        raw_df = generate_food_waste_dataset(output_path=RAW_DATA_PATH)
    else:
        raw_df = pd.read_csv(RAW_DATA_PATH)

    train_df, test_df = chronological_train_test_split(raw_df, save_parquet=True)
    x_train = train_df[FEATURE_COLUMNS]
    y_train = train_df[TARGET_COLUMN].values
    x_test = test_df[FEATURE_COLUMNS]
    y_test = test_df[TARGET_COLUMN].values

    benchmarks: list[dict[str, Any]] = []
    trained_pipelines: Dict[str, Pipeline] = {}

    for model_name, estimator in _candidate_models().items():
        pipeline = Pipeline(
            steps=[
                ("preprocessor", build_preprocessor()),
                ("regressor", estimator),
            ]
        )
        pipeline.fit(x_train, y_train)
        preds = np.clip(pipeline.predict(x_test), 0.0, None)

        rmse = float(root_mean_squared_error(y_test, preds))
        mae = float(mean_absolute_error(y_test, preds))
        r2 = float(r2_score(y_test, preds))

        benchmarks.append(
            {
                "model_name": model_name,
                "rmse": round(rmse, 3),
                "mae": round(mae, 3),
                "r2": round(r2, 4),
            }
        )
        trained_pipelines[model_name] = pipeline

    benchmarks.sort(key=lambda item: item["rmse"])
    best_model_name = benchmarks[0]["model_name"]
    best_pipeline = trained_pipelines[best_model_name]

    # Build SHAP TreeExplainer on the best tree model (fallback to LightGBM if linear wins)
    explainer_pipeline = best_pipeline
    explainer_name = best_model_name
    if best_model_name == "Linear Regression":
        explainer_name = "LightGBM"
        explainer_pipeline = trained_pipelines["LightGBM"]

    preprocessor = explainer_pipeline.named_steps["preprocessor"]
    regressor = explainer_pipeline.named_steps["regressor"]
    feature_names = list(preprocessor.get_feature_names_out())

    tree_explainer = shap.TreeExplainer(regressor)

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {
            "model_name": best_model_name,
            "pipeline": best_pipeline,
            "feature_names": feature_names,
        },
        BEST_MODEL_PATH,
    )
    joblib.dump(
        {
            "explainer_model_name": explainer_name,
            "explainer": tree_explainer,
            "preprocessor": preprocessor,
            "feature_names": feature_names,
        },
        SHAP_EXPLAINER_PATH,
    )

    summary = {
        "best_model": best_model_name,
        "train_rows": int(len(train_df)),
        "test_rows": int(len(test_df)),
        "train_years": "2020-2024",
        "test_years": "2025-2026",
        "benchmarks": benchmarks,
    }
    METRICS_PATH.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return summary


if __name__ == "__main__":
    results = train_and_benchmark()
    print(f"Best model: {results['best_model']}")
    for row in results["benchmarks"]:
        print(
            f"  - {row['model_name']:<18} "
            f"RMSE: {row['rmse']:8.3f} | MAE: {row['mae']:8.3f} | R2: {row['r2']:.4f}"
        )
