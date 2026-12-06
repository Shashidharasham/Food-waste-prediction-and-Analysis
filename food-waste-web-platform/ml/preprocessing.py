"""Feature engineering, ColumnTransformer preprocessing, and chronological splits."""

from __future__ import annotations

from pathlib import Path
from typing import List, Tuple

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from ml.data_generator import CATEGORY_FACTORS, REGION_PROFILES, URBAN_TIER_FACTORS

BASE_DIR = Path(__file__).resolve().parent.parent
PROCESSED_DIR = BASE_DIR / "data" / "processed"
TRAIN_PARQUET_PATH = PROCESSED_DIR / "train_2020_2024.parquet"
TEST_PARQUET_PATH = PROCESSED_DIR / "test_2025_2026.parquet"

CATEGORICAL_FEATURES: List[str] = [
    "region",
    "urban_tier",
    "food_category",
    "supply_chain_stage",
]

NUMERIC_FEATURES: List[str] = [
    "year",
    "month_sin",
    "month_cos",
    "cold_storage_capacity_mt",
    "avg_temp_c",
    "precipitation_mm",
    "holiday_peak",
    "prev_month_waste",
    "cold_storage_deficit_ratio",
]

FEATURE_COLUMNS: List[str] = CATEGORICAL_FEATURES + NUMERIC_FEATURES
TARGET_COLUMN = "food_waste_tonnes"


def compute_cold_storage_deficit_ratio(
    region: str,
    urban_tier: str,
    food_category: str,
    cold_storage_capacity_mt: float,
) -> float:
    """Estimate normalized cold-storage shortfall ratio in [0.0, 1.0]."""
    base_tonnes, _, _, perishability = CATEGORY_FACTORS.get(
        food_category, (160.0, 50000.0, 2.0, 1.0)
    )
    region_scale = REGION_PROFILES.get(region, {"scale": 1.0})["scale"]
    vol_mult = URBAN_TIER_FACTORS.get(urban_tier, (1.0, 1.0))[0]
    required_cold_mt = base_tonnes * region_scale * vol_mult * perishability * 1.48
    deficit = (required_cold_mt - float(cold_storage_capacity_mt)) / max(
        required_cold_mt, 1.0
    )
    return float(np.clip(deficit, 0.0, 1.0))


def engineer_features(df: pd.DataFrame) -> pd.DataFrame:
    """Add cyclical month encoding, prev_month_waste lag, and cold-storage deficit."""
    enriched = df.copy()
    enriched = enriched.sort_values(
        ["region", "urban_tier", "food_category", "supply_chain_stage", "year", "month"]
    ).reset_index(drop=True)

    radians = 2.0 * np.pi * enriched["month"].astype(float) / 12.0
    enriched["month_sin"] = np.sin(radians).round(6)
    enriched["month_cos"] = np.cos(radians).round(6)

    if "prev_month_waste" not in enriched.columns:
        group_cols = ["region", "urban_tier", "food_category", "supply_chain_stage"]
        enriched["prev_month_waste"] = (
            enriched.groupby(group_cols)[TARGET_COLUMN].shift(1)
        )
        # Backfill initial 2020-01 step using series median
        series_medians = enriched.groupby(group_cols)[TARGET_COLUMN].transform("median")
        enriched["prev_month_waste"] = enriched["prev_month_waste"].fillna(series_medians)

    enriched["cold_storage_deficit_ratio"] = [
        round(
            compute_cold_storage_deficit_ratio(r, u, c, cap),
            4,
        )
        for r, u, c, cap in zip(
            enriched["region"],
            enriched["urban_tier"],
            enriched["food_category"],
            enriched["cold_storage_capacity_mt"],
        )
    ]

    return enriched


def build_single_inference_frame(payload: dict) -> pd.DataFrame:
    """Create a 1-row feature DataFrame for live API inference."""
    month = int(payload["month"])
    radians = 2.0 * np.pi * month / 12.0
    deficit_ratio = compute_cold_storage_deficit_ratio(
        region=payload["region"],
        urban_tier=payload["urban_tier"],
        food_category=payload["food_category"],
        cold_storage_capacity_mt=float(payload["cold_storage_capacity_mt"]),
    )

    row = {
        "region": payload["region"],
        "urban_tier": payload["urban_tier"],
        "food_category": payload["food_category"],
        "supply_chain_stage": payload["supply_chain_stage"],
        "year": int(payload["year"]),
        "month_sin": round(float(np.sin(radians)), 6),
        "month_cos": round(float(np.cos(radians)), 6),
        "cold_storage_capacity_mt": float(payload["cold_storage_capacity_mt"]),
        "avg_temp_c": float(payload["avg_temp_c"]),
        "precipitation_mm": float(payload["precipitation_mm"]),
        "holiday_peak": int(payload["holiday_peak"]),
        "prev_month_waste": float(payload["prev_month_waste"]),
        "cold_storage_deficit_ratio": round(deficit_ratio, 4),
    }
    return pd.DataFrame([row], columns=FEATURE_COLUMNS)


def build_preprocessor() -> ColumnTransformer:
    """Build scikit-learn ColumnTransformer with OneHotEncoder and StandardScaler."""
    return ColumnTransformer(
        transformers=[
            (
                "categorical",
                OneHotEncoder(handle_unknown="ignore", sparse_output=False),
                CATEGORICAL_FEATURES,
            ),
            (
                "numeric",
                StandardScaler(),
                NUMERIC_FEATURES,
            ),
        ],
        remainder="drop",
        verbose_feature_names_out=False,
    )


def chronological_train_test_split(
    df: pd.DataFrame,
    save_parquet: bool = True,
) -> Tuple[pd.DataFrame, pd.DataFrame]:
    """Split engineered dataset chronologically: Train (2020-2024), Test (2025-2026)."""
    engineered = engineer_features(df)
    train_df = engineered[engineered["year"] <= 2024].reset_index(drop=True)
    test_df = engineered[engineered["year"] >= 2025].reset_index(drop=True)

    if save_parquet:
        PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
        train_df.to_parquet(TRAIN_PARQUET_PATH, index=False)
        test_df.to_parquet(TEST_PARQUET_PATH, index=False)

    return train_df, test_df
