"""Pydantic v2 validation schemas for India Edition prediction, simulation, and upload endpoints."""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field

RegionLiteral = Literal[
    "Maharashtra",
    "Uttar Pradesh",
    "Punjab & Haryana",
    "Tamil Nadu",
    "Karnataka",
    "West Bengal",
    "Gujarat",
    "Bihar & Eastern Belt",
]

UrbanTierLiteral = Literal[
    "Metro Tier 1",
    "Tier 2 & Tier 3 Cities",
    "Rural & Mandi Belt",
]

FoodCategoryLiteral = Literal[
    "Fruits & Vegetables",
    "Dairy & Milk Products",
    "Cereals, Rice & Pulses",
    "Meat & Poultry",
    "Fish & Seafood",
    "Packaged, Spices & Dry Goods",
]

SupplyChainStageLiteral = Literal[
    "Farmgate & Post-Harvest",
    "Mandi, Cold Storage & Transit",
    "Retail & Kirana",
    "Household",
    "Hotels, Weddings & Food Service",
]


class PredictionRequest(BaseModel):
    """Validated payload for POST /api/predict."""

    region: RegionLiteral
    urban_tier: UrbanTierLiteral
    food_category: FoodCategoryLiteral
    supply_chain_stage: SupplyChainStageLiteral
    year: int = Field(default=2026, ge=2020, le=2035)
    month: int = Field(default=7, ge=1, le=12)
    cold_storage_capacity_mt: float = Field(default=260.0, ge=10.0, le=5000.0)
    avg_temp_c: float = Field(default=30.8, ge=0.0, le=52.0)
    precipitation_mm: float = Field(default=245.0, ge=0.0, le=800.0)
    holiday_peak: int = Field(default=0, ge=0, le=1)
    prev_month_waste: float = Field(default=540.0, ge=0.0, le=25000.0)


class ShapContribution(BaseModel):
    """Single feature contribution from SHAP TreeExplainer."""

    feature: str
    shap_value: float


class PredictionResponse(BaseModel):
    """Response payload for POST /api/predict."""

    record_id: int
    model_name: str
    predicted_waste_tonnes: float
    predicted_economic_loss_inr: float
    predicted_co2_tonnes: float
    cold_storage_deficit_ratio: float
    base_value: float
    shap_contributions: List[ShapContribution]
    shap_chart: Dict[str, Any]


class SimulationRequest(BaseModel):
    """Validated payload for POST /api/simulate."""

    cold_storage_expansion_pct: float = Field(default=25.0, ge=0.0, le=100.0)
    surplus_redistribution_pct: float = Field(default=20.0, ge=0.0, le=80.0)
    region_filter: str = Field(default="All States & Regions", max_length=64)
    category_filter: str = Field(default="All Categories", max_length=64)
    save_scenario: bool = Field(default=False)
    scenario_name: Optional[str] = Field(default=None, max_length=120)


class StageSimulationItem(BaseModel):
    """Stage-level baseline vs. post-intervention totals."""

    stage: str
    baseline_tonnes: float
    projected_tonnes: float
    saved_tonnes: float


class SimulationResponse(BaseModel):
    """Response payload for POST /api/simulate."""

    reference_year: int
    region_filter: str
    category_filter: str
    cold_storage_expansion_pct: float
    surplus_redistribution_pct: float
    baseline_waste_tonnes: float
    projected_waste_tonnes: float
    food_saved_tonnes: float
    reduction_pct: float
    economic_saved_inr: float
    co2_saved_tonnes: float
    stage_breakdown: List[StageSimulationItem]
    comparison_chart: Dict[str, Any]
    saved_scenario_id: Optional[int] = None


class UploadAnalysisResponse(BaseModel):
    """Summary returned after analyzing a custom uploaded CSV file."""

    upload_id: int
    filename: str
    row_count: int
    total_waste_tonnes: float
    total_economic_loss_inr: float
    total_co2_tonnes: float
    top_region: str
    top_category: str
    chart: Dict[str, Any]
