"""Synthetic Indian monthly food waste dataset generator (20,160 rows, 2020-2026)."""

from __future__ import annotations

import math
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np
import pandas as pd

from database.db import engine as db_engine, init_db

BASE_DIR = Path(__file__).resolve().parent.parent
RAW_DATA_PATH = BASE_DIR / "data" / "raw" / "food_waste_india_20000.csv"

REGIONS: List[str] = [
    "Maharashtra",
    "Uttar Pradesh",
    "Punjab & Haryana",
    "Tamil Nadu",
    "Karnataka",
    "West Bengal",
    "Gujarat",
    "Bihar & Eastern Belt",
]

URBAN_TIERS: List[str] = [
    "Metro Tier 1",
    "Tier 2 & Tier 3 Cities",
    "Rural & Mandi Belt",
]

FOOD_CATEGORIES: List[str] = [
    "Fruits & Vegetables",
    "Dairy & Milk Products",
    "Cereals, Rice & Pulses",
    "Meat & Poultry",
    "Fish & Seafood",
    "Packaged, Spices & Dry Goods",
]

SUPPLY_CHAIN_STAGES: List[str] = [
    "Farmgate & Post-Harvest",
    "Mandi, Cold Storage & Transit",
    "Retail & Kirana",
    "Household",
    "Hotels, Weddings & Food Service",
]

# Wholesale Indian valuation (INR per metric tonne) and GHG factor (tCO2e per tonne)
CATEGORY_FACTORS: Dict[str, Tuple[float, float, float, float]] = {
    # category: (base_tonnes, inr_per_tonne, co2_per_tonne, perishability)
    "Fruits & Vegetables": (255.0, 42000.0, 1.35, 1.50),
    "Dairy & Milk Products": (175.0, 68000.0, 3.15, 1.40),
    "Cereals, Rice & Pulses": (210.0, 38500.0, 1.65, 0.72),
    "Meat & Poultry": (98.0, 245000.0, 11.40, 1.42),
    "Fish & Seafood": (92.0, 285000.0, 5.20, 1.58),
    "Packaged, Spices & Dry Goods": (88.0, 115000.0, 1.15, 0.36),
}

REGION_PROFILES: Dict[str, Dict[str, float]] = {
    "Maharashtra": {
        "scale": 1.34,
        "base_temp": 27.5,
        "temp_amp": 5.5,
        "base_precip": 95.0,
        "monsoon_boost": 215.0,
        "cold_cap": 460.0,
        "upstream_bias": 1.18,
        "downstream_bias": 1.24,
    },
    "Uttar Pradesh": {
        "scale": 1.52,
        "base_temp": 25.5,
        "temp_amp": 10.5,
        "base_precip": 72.0,
        "monsoon_boost": 165.0,
        "cold_cap": 510.0,
        "upstream_bias": 1.38,
        "downstream_bias": 1.04,
    },
    "Punjab & Haryana": {
        "scale": 1.16,
        "base_temp": 24.0,
        "temp_amp": 12.0,
        "base_precip": 55.0,
        "monsoon_boost": 125.0,
        "cold_cap": 640.0,
        "upstream_bias": 0.96,
        "downstream_bias": 1.12,
    },
    "Tamil Nadu": {
        "scale": 1.18,
        "base_temp": 29.5,
        "temp_amp": 3.4,
        "base_precip": 88.0,
        "monsoon_boost": 155.0,
        "cold_cap": 410.0,
        "upstream_bias": 1.12,
        "downstream_bias": 1.18,
    },
    "Karnataka": {
        "scale": 1.14,
        "base_temp": 25.0,
        "temp_amp": 4.2,
        "base_precip": 92.0,
        "monsoon_boost": 185.0,
        "cold_cap": 430.0,
        "upstream_bias": 1.08,
        "downstream_bias": 1.22,
    },
    "West Bengal": {
        "scale": 1.28,
        "base_temp": 27.0,
        "temp_amp": 6.2,
        "base_precip": 112.0,
        "monsoon_boost": 245.0,
        "cold_cap": 340.0,
        "upstream_bias": 1.44,
        "downstream_bias": 0.98,
    },
    "Gujarat": {
        "scale": 1.12,
        "base_temp": 28.0,
        "temp_amp": 7.2,
        "base_precip": 62.0,
        "monsoon_boost": 145.0,
        "cold_cap": 575.0,
        "upstream_bias": 0.98,
        "downstream_bias": 1.14,
    },
    "Bihar & Eastern Belt": {
        "scale": 1.26,
        "base_temp": 26.2,
        "temp_amp": 8.4,
        "base_precip": 96.0,
        "monsoon_boost": 210.0,
        "cold_cap": 215.0,
        "upstream_bias": 1.62,
        "downstream_bias": 0.82,
    },
}

URBAN_TIER_FACTORS: Dict[str, Tuple[float, float]] = {
    "Metro Tier 1": (1.26, 1.35),
    "Tier 2 & Tier 3 Cities": (1.02, 0.92),
    "Rural & Mandi Belt": (0.86, 0.52),
}

STAGE_MULTIPLIERS: Dict[str, Tuple[float, bool]] = {
    "Farmgate & Post-Harvest": (1.26, True),
    "Mandi, Cold Storage & Transit": (1.04, True),
    "Retail & Kirana": (0.84, False),
    "Household": (1.18, False),
    "Hotels, Weddings & Food Service": (0.98, False),
}

HOLIDAY_MONTHS: Dict[str, set[int]] = {
    "Maharashtra": {9, 10, 11, 12},
    "Uttar Pradesh": {3, 10, 11, 12},
    "Punjab & Haryana": {4, 10, 11, 12},
    "Tamil Nadu": {1, 10, 11},
    "Karnataka": {9, 10, 11},
    "West Bengal": {4, 10, 11},
    "Gujarat": {1, 10, 11},
    "Bihar & Eastern Belt": {3, 10, 11},
}


def compute_economic_and_co2(
    food_category: str,
    waste_tonnes: float,
) -> Tuple[float, float]:
    """Compute economic loss (INR) and CO2e (tonnes) for a waste volume."""
    _, inr_per_t, co2_per_t, _ = CATEGORY_FACTORS[food_category]
    return round(waste_tonnes * inr_per_t, 2), round(waste_tonnes * co2_per_t, 2)


def generate_food_waste_dataset(
    start_year: int = 2020,
    end_year: int = 2026,
    seed: int = 42,
    output_path: Path | None = RAW_DATA_PATH,
    save_to_sqlite: bool = True,
) -> pd.DataFrame:
    """Generate 20,160 realistic Indian monthly records (2020-2026) and store in SQLite."""
    rng = np.random.default_rng(seed)

    # 8 Indian regions x 3 urban tiers x 6 categories x 5 stages = 720 series.
    # Selecting combo_idx % 3 == 0 yields 240 perfectly balanced 84-month series
    # (240 * 84 = 20,160 rows).
    series_keys: List[Tuple[str, str, str, str]] = []
    combo_idx = 0
    for region in REGIONS:
        for urban_tier in URBAN_TIERS:
            for category in FOOD_CATEGORIES:
                for stage in SUPPLY_CHAIN_STAGES:
                    if combo_idx % 3 == 0:
                        series_keys.append((region, urban_tier, category, stage))
                    combo_idx += 1

    rows: List[dict] = []
    for region, urban_tier, category, stage in series_keys:
        profile = REGION_PROFILES[region]
        vol_mult, cold_mult = URBAN_TIER_FACTORS[urban_tier]
        base_tonnes, inr_per_t, co2_per_t, perishability = CATEGORY_FACTORS[category]
        stage_mult, is_upstream = STAGE_MULTIPLIERS[stage]
        stage_region_bias = (
            profile["upstream_bias"] if is_upstream else profile["downstream_bias"]
        )

        capacity_base = profile["cold_cap"] * cold_mult * rng.uniform(0.86, 1.14)
        prev_waste = None

        for year in range(start_year, end_year + 1):
            year_offset = year - start_year
            infra_growth = 1.0 + 0.03 * year_offset
            demand_growth = 1.0 + 0.018 * year_offset

            for month in range(1, 13):
                temp_phase = 2.0 * math.pi * (month - 5) / 12.0
                avg_temp_c = float(
                    np.clip(
                        profile["base_temp"]
                        + profile["temp_amp"] * math.cos(temp_phase)
                        + rng.normal(0.0, 1.5),
                        8.0,
                        45.0,
                    )
                )

                is_monsoon = (
                    (10 <= month <= 12)
                    if region == "Tamil Nadu"
                    else (6 <= month <= 9)
                )
                monsoon_factor = (
                    profile["monsoon_boost"]
                    * (1.15 if month in {7, 8, 11} else 0.85)
                    if is_monsoon
                    else 0.0
                )
                precipitation_mm = max(
                    5.0,
                    profile["base_precip"] * 0.45
                    + monsoon_factor
                    + rng.normal(0.0, 18.0),
                )

                holiday_peak = 1 if month in HOLIDAY_MONTHS[region] else 0
                cold_storage_capacity_mt = max(
                    35.0,
                    capacity_base * infra_growth * rng.uniform(0.96, 1.04),
                )

                required_cold_mt = (
                    base_tonnes * profile["scale"] * vol_mult * perishability * 1.48
                )
                deficit_ratio = max(
                    0.0,
                    min(
                        1.0,
                        (required_cold_mt - cold_storage_capacity_mt)
                        / max(required_cold_mt, 1.0),
                    ),
                )

                temp_stress = 1.0 + max(0.0, avg_temp_c - 21.0) * 0.018 * perishability
                monsoon_disruption = (
                    1.0 + max(0.0, precipitation_mm - 135.0) * 0.0019
                    if is_upstream
                    else 1.0 + max(0.0, precipitation_mm - 180.0) * 0.0005
                )
                cold_penalty = (
                    1.0 + deficit_ratio * (0.72 if is_upstream else 0.24) * perishability
                )
                festival_boost = 1.0 + (
                    0.29
                    if holiday_peak and stage == "Hotels, Weddings & Food Service"
                    else 0.21
                    if holiday_peak and not is_upstream
                    else 0.09
                    if holiday_peak
                    else 0.0
                )

                structural_waste = (
                    base_tonnes
                    * profile["scale"]
                    * vol_mult
                    * stage_mult
                    * stage_region_bias
                    * demand_growth
                    * temp_stress
                    * monsoon_disruption
                    * cold_penalty
                    * festival_boost
                )

                if prev_waste is None:
                    waste_tonnes = structural_waste * rng.uniform(0.94, 1.06)
                else:
                    waste_tonnes = (
                        0.72 * structural_waste
                        + 0.28 * prev_waste
                        + rng.normal(0.0, structural_waste * 0.036)
                    )

                waste_tonnes = max(15.0, float(waste_tonnes))
                economic_loss_inr = waste_tonnes * inr_per_t
                co2_equivalent_tonnes = waste_tonnes * co2_per_t

                rows.append(
                    {
                        "date": f"{year:04d}-{month:02d}-01",
                        "year": year,
                        "month": month,
                        "region": region,
                        "urban_tier": urban_tier,
                        "food_category": category,
                        "supply_chain_stage": stage,
                        "cold_storage_capacity_mt": round(cold_storage_capacity_mt, 2),
                        "avg_temp_c": round(avg_temp_c, 2),
                        "precipitation_mm": round(precipitation_mm, 2),
                        "holiday_peak": holiday_peak,
                        "food_waste_tonnes": round(waste_tonnes, 2),
                        "economic_loss_inr": round(economic_loss_inr, 2),
                        "co2_equivalent_tonnes": round(co2_equivalent_tonnes, 2),
                    }
                )
                prev_waste = waste_tonnes

    df = (
        pd.DataFrame(rows)
        .sort_values(
            ["year", "month", "region", "urban_tier", "food_category", "supply_chain_stage"]
        )
        .reset_index(drop=True)
    )

    if output_path is not None:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        df.to_csv(output_path, index=False)

    if save_to_sqlite:
        init_db()
        df.to_sql("food_waste_records", db_engine, if_exists="replace", index=False)

    return df


if __name__ == "__main__":
    generated_df = generate_food_waste_dataset()
    print(
        f"Generated and persisted {len(generated_df):,} Indian monthly food waste records "
        f"({generated_df['year'].min()}-{generated_df['year'].max()}) "
        f"to SQLite and {RAW_DATA_PATH}"
    )
