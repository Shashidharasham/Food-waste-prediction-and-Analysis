"""Policy intervention simulator for Indian cold-storage expansion and surplus redistribution."""

from __future__ import annotations

from typing import Dict, Optional

import pandas as pd

from ml.data_generator import CATEGORY_FACTORS

UPSTREAM_STAGES = {"Farmgate & Post-Harvest", "Mandi, Cold Storage & Transit"}
DOWNSTREAM_STAGES = {
    "Retail & Kirana",
    "Household",
    "Hotels, Weddings & Food Service",
}


def simulate_policy_intervention(
    df: pd.DataFrame,
    cold_storage_expansion_pct: float,
    surplus_redistribution_pct: float,
    region_filter: Optional[str] = None,
    category_filter: Optional[str] = None,
) -> Dict[str, object]:
    """Simulate annual Indian waste, INR, and CO2e reductions under policy levers."""
    cold_pct = max(0.0, min(100.0, float(cold_storage_expansion_pct)))
    redist_pct = max(0.0, min(80.0, float(surplus_redistribution_pct)))

    scoped = df.copy()
    if region_filter and region_filter not in {"All States & Regions", "All Regions"}:
        scoped = scoped[scoped["region"] == region_filter]
    if category_filter and category_filter != "All Categories":
        scoped = scoped[scoped["food_category"] == category_filter]

    if scoped.empty:
        return {
            "reference_year": 2026,
            "region_filter": region_filter or "All States & Regions",
            "category_filter": category_filter or "All Categories",
            "cold_storage_expansion_pct": cold_pct,
            "surplus_redistribution_pct": redist_pct,
            "baseline_waste_tonnes": 0.0,
            "projected_waste_tonnes": 0.0,
            "food_saved_tonnes": 0.0,
            "reduction_pct": 0.0,
            "economic_saved_inr": 0.0,
            "co2_saved_tonnes": 0.0,
            "stage_breakdown": [],
        }

    latest_year = int(scoped["year"].max())
    annual = scoped[scoped["year"] == latest_year].copy()

    perishability_map = {k: v[3] for k, v in CATEGORY_FACTORS.items()}
    perish = annual["food_category"].map(perishability_map).fillna(1.0)

    is_upstream = annual["supply_chain_stage"].isin(UPSTREAM_STAGES)
    is_retail_hosp = annual["supply_chain_stage"].isin(
        {"Retail & Kirana", "Hotels, Weddings & Food Service"}
    )

    cold_effect = (cold_pct / 100.0) ** 0.85
    cold_reduction_rate = (
        is_upstream.astype(float) * (0.36 * cold_effect * (perish / 1.25))
        + (~is_upstream).astype(float) * (0.09 * cold_effect * (perish / 1.25))
    ).clip(0.0, 0.58)

    redist_effect = redist_pct / 100.0
    redist_reduction_rate = (
        is_retail_hosp.astype(float) * (0.46 * redist_effect)
        + is_upstream.astype(float) * (0.16 * redist_effect)
        + (annual["supply_chain_stage"] == "Household").astype(float)
        * (0.12 * redist_effect)
    ).clip(0.0, 0.52)

    combined_retention = (1.0 - cold_reduction_rate) * (1.0 - redist_reduction_rate)
    annual["projected_waste_tonnes"] = annual["food_waste_tonnes"] * combined_retention
    annual["saved_tonnes"] = annual["food_waste_tonnes"] - annual["projected_waste_tonnes"]

    inr_per_t = annual["economic_loss_inr"] / annual["food_waste_tonnes"].clip(lower=1e-6)
    co2_per_t = annual["co2_equivalent_tonnes"] / annual["food_waste_tonnes"].clip(lower=1e-6)
    annual["saved_inr"] = annual["saved_tonnes"] * inr_per_t
    annual["saved_co2"] = annual["saved_tonnes"] * co2_per_t

    baseline_total = float(annual["food_waste_tonnes"].sum())
    projected_total = float(annual["projected_waste_tonnes"].sum())
    saved_total = float(annual["saved_tonnes"].sum())

    stage_summary = (
        annual.groupby("supply_chain_stage", as_index=False)
        .agg(
            baseline_tonnes=("food_waste_tonnes", "sum"),
            projected_tonnes=("projected_waste_tonnes", "sum"),
            saved_tonnes=("saved_tonnes", "sum"),
        )
        .sort_values("baseline_tonnes", ascending=False)
    )

    return {
        "reference_year": latest_year,
        "region_filter": region_filter or "All States & Regions",
        "category_filter": category_filter or "All Categories",
        "cold_storage_expansion_pct": round(cold_pct, 1),
        "surplus_redistribution_pct": round(redist_pct, 1),
        "baseline_waste_tonnes": round(baseline_total, 2),
        "projected_waste_tonnes": round(projected_total, 2),
        "food_saved_tonnes": round(saved_total, 2),
        "reduction_pct": round((saved_total / max(baseline_total, 1e-6)) * 100.0, 2),
        "economic_saved_inr": round(float(annual["saved_inr"].sum()), 2),
        "co2_saved_tonnes": round(float(annual["saved_co2"].sum()), 2),
        "stage_breakdown": [
            {
                "stage": row["supply_chain_stage"],
                "baseline_tonnes": round(float(row["baseline_tonnes"]), 2),
                "projected_tonnes": round(float(row["projected_tonnes"]), 2),
                "saved_tonnes": round(float(row["saved_tonnes"]), 2),
            }
            for _, row in stage_summary.iterrows()
        ],
    }
