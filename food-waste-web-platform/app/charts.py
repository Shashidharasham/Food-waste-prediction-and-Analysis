"""Server-side Python Plotly chart builders returning JSON-serializable dicts (India Edition)."""

from __future__ import annotations

import json
from typing import Any, Dict, List

import pandas as pd
import plotly.graph_objects as go

UPSTREAM_STAGES = {"Farmgate & Post-Harvest", "Mandi, Cold Storage & Transit"}

BASE_LAYOUT: Dict[str, Any] = {
    "paper_bgcolor": "rgba(0,0,0,0)",
    "plot_bgcolor": "rgba(0,0,0,0)",
    "font": {
        "family": "DM Sans, -apple-system, BlinkMacSystemFont, sans-serif",
        "color": "#11181C",
        "size": 12,
    },
    "margin": {"l": 58, "r": 24, "t": 28, "b": 72},
    "hoverlabel": {
        "bgcolor": "#0E1715",
        "font": {"color": "#FFFFFF", "size": 12},
        "bordercolor": "#0E1715",
    },
}


def _to_dict(fig: go.Figure) -> Dict[str, Any]:
    """Serialize a Plotly Figure safely to plain Python dictionary."""
    return json.loads(fig.to_json())


def build_regional_waste_chart(df: pd.DataFrame) -> Dict[str, Any]:
    """Grouped bar chart of total waste tonnes and CO2e impact by Indian state/region."""
    grouped = (
        df.groupby("region", as_index=False)
        .agg(
            waste_tonnes=("food_waste_tonnes", "sum"),
            co2_tonnes=("co2_equivalent_tonnes", "sum"),
        )
        .sort_values("waste_tonnes", ascending=False)
    )

    fig = go.Figure()
    fig.add_trace(
        go.Bar(
            name="Food Waste (Tonnes)",
            x=grouped["region"].tolist(),
            y=grouped["waste_tonnes"].round(1).tolist(),
            marker_color="#0F766E",
            hovertemplate="%{x}<br>Waste: %{y:,.0f} t<extra></extra>",
        )
    )
    fig.add_trace(
        go.Bar(
            name="CO2 Equivalent (Tonnes)",
            x=grouped["region"].tolist(),
            y=grouped["co2_tonnes"].round(1).tolist(),
            marker_color="#B45309",
            hovertemplate="%{x}<br>CO2e: %{y:,.0f} t<extra></extra>",
        )
    )
    fig.update_layout(
        **BASE_LAYOUT,
        barmode="group",
        legend={"orientation": "h", "y": 1.12, "x": 0},
        xaxis={"showgrid": False, "tickangle": -18},
        yaxis={"gridcolor": "#E4E7EC", "title": "Tonnes"},
        height=350,
    )
    return _to_dict(fig)


def build_category_loss_chart(df: pd.DataFrame) -> Dict[str, Any]:
    """Horizontal bar chart of economic loss (INR Crores) by Indian food category."""
    grouped = (
        df.groupby("food_category", as_index=False)
        .agg(
            economic_loss_inr=("economic_loss_inr", "sum"),
            waste_tonnes=("food_waste_tonnes", "sum"),
        )
        .sort_values("economic_loss_inr", ascending=True)
    )

    fig = go.Figure(
        go.Bar(
            x=(grouped["economic_loss_inr"] / 1e7).round(2).tolist(),
            y=grouped["food_category"].tolist(),
            orientation="h",
            marker_color="#1D4ED8",
            customdata=grouped["waste_tonnes"].round(0).tolist(),
            hovertemplate=(
                "%{y}<br>Economic Loss: ₹%{x:,.1f} Cr"
                "<br>Waste Volume: %{customdata:,.0f} t<extra></extra>"
            ),
        )
    )
    fig.update_layout(
        **BASE_LAYOUT,
        margin={"l": 175, "r": 24, "t": 20, "b": 48},
        xaxis={"gridcolor": "#E4E7EC", "title": "Economic Loss (₹ Crores)"},
        yaxis={"showgrid": False},
        height=350,
    )
    return _to_dict(fig)


def build_upstream_downstream_chart(df: pd.DataFrame) -> Dict[str, Any]:
    """Stacked regional comparison of Upstream Food Loss vs. Downstream Food Waste."""
    temp = df.copy()
    temp["segment"] = temp["supply_chain_stage"].apply(
        lambda s: "Upstream Food Loss" if s in UPSTREAM_STAGES else "Downstream Food Waste"
    )
    pivot = (
        temp.groupby(["region", "segment"], as_index=False)["food_waste_tonnes"]
        .sum()
        .pivot(index="region", columns="segment", values="food_waste_tonnes")
        .fillna(0.0)
    )
    pivot["total"] = pivot.sum(axis=1)
    pivot = pivot.sort_values("total", ascending=False)

    fig = go.Figure()
    fig.add_trace(
        go.Bar(
            name="Upstream Loss (Farmgate, Mandi & Cold Transit)",
            x=pivot.index.tolist(),
            y=pivot.get("Upstream Food Loss", pd.Series(dtype=float)).round(1).tolist(),
            marker_color="#B45309",
        )
    )
    fig.add_trace(
        go.Bar(
            name="Downstream Waste (Kirana, Household & Weddings)",
            x=pivot.index.tolist(),
            y=pivot.get("Downstream Food Waste", pd.Series(dtype=float)).round(1).tolist(),
            marker_color="#0F766E",
        )
    )
    fig.update_layout(
        **BASE_LAYOUT,
        barmode="stack",
        legend={"orientation": "h", "y": 1.14, "x": 0},
        xaxis={"showgrid": False, "tickangle": -18},
        yaxis={"gridcolor": "#E4E7EC", "title": "Total Tonnes (2020-2026)"},
        height=360,
    )
    return _to_dict(fig)


def build_seasonal_climate_chart(df: pd.DataFrame) -> Dict[str, Any]:
    """Monthly trend comparing average waste against summer heat and monsoon rainfall."""
    monthly = (
        df.groupby("month", as_index=False)
        .agg(
            avg_waste=("food_waste_tonnes", "mean"),
            avg_temp=("avg_temp_c", "mean"),
            avg_precip=("precipitation_mm", "mean"),
        )
        .sort_values("month")
    )
    month_labels = [
        "Jan", "Feb", "Mar", "Apr", "May", "Jun",
        "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ]
    x_labels = [month_labels[int(m) - 1] for m in monthly["month"]]

    fig = go.Figure()
    fig.add_trace(
        go.Bar(
            name="Avg Monthly Waste (Tonnes)",
            x=x_labels,
            y=monthly["avg_waste"].round(1).tolist(),
            marker_color="rgba(15, 118, 110, 0.78)",
            yaxis="y",
        )
    )
    fig.add_trace(
        go.Scatter(
            name="Avg Temperature (C)",
            x=x_labels,
            y=monthly["avg_temp"].round(1).tolist(),
            mode="lines+markers",
            line={"color": "#B91C1C", "width": 2.5},
            yaxis="y2",
        )
    )
    fig.add_trace(
        go.Scatter(
            name="Monsoon Rainfall (mm / 6)",
            x=x_labels,
            y=(monthly["avg_precip"] / 6.0).round(1).tolist(),
            mode="lines+markers",
            line={"color": "#1D4ED8", "width": 2, "dash": "dot"},
            yaxis="y2",
        )
    )
    fig.update_layout(
        **BASE_LAYOUT,
        legend={"orientation": "h", "y": 1.16, "x": 0},
        xaxis={"showgrid": False},
        yaxis={"title": "Avg Waste (Tonnes)", "gridcolor": "#E4E7EC"},
        yaxis2={
            "title": "Temp (C) / Scaled Rain",
            "overlaying": "y",
            "side": "right",
            "showgrid": False,
        },
        height=360,
    )
    return _to_dict(fig)


def build_holiday_spike_chart(df: pd.DataFrame) -> Dict[str, Any]:
    """Compare average monthly waste during Indian festival/wedding peaks vs. standard months."""
    grouped = (
        df.groupby(["supply_chain_stage", "holiday_peak"], as_index=False)[
            "food_waste_tonnes"
        ]
        .mean()
        .pivot(index="supply_chain_stage", columns="holiday_peak", values="food_waste_tonnes")
        .fillna(0.0)
    )
    stages = grouped.index.tolist()

    fig = go.Figure()
    fig.add_trace(
        go.Bar(
            name="Standard Month",
            x=stages,
            y=grouped.get(0, pd.Series(dtype=float)).round(1).tolist(),
            marker_color="#64748B",
        )
    )
    fig.add_trace(
        go.Bar(
            name="Festival & Wedding Peak",
            x=stages,
            y=grouped.get(1, pd.Series(dtype=float)).round(1).tolist(),
            marker_color="#B91C1C",
        )
    )
    fig.update_layout(
        **BASE_LAYOUT,
        barmode="group",
        legend={"orientation": "h", "y": 1.14, "x": 0},
        xaxis={"showgrid": False, "tickangle": -14},
        yaxis={"gridcolor": "#E4E7EC", "title": "Mean Monthly Waste (Tonnes)"},
        height=340,
    )
    return _to_dict(fig)


def build_shap_bar_chart(contributions: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Horizontal bar chart of top SHAP feature contributions for a prediction."""
    ordered = list(reversed(contributions))
    labels = [item["feature"] for item in ordered]
    values = [round(float(item["shap_value"]), 2) for item in ordered]
    colors = ["#B91C1C" if val >= 0 else "#15803D" for val in values]

    fig = go.Figure(
        go.Bar(
            x=values,
            y=labels,
            orientation="h",
            marker_color=colors,
            hovertemplate="%{y}<br>SHAP Impact: %{x:+.2f} tonnes<extra></extra>",
        )
    )
    fig.update_layout(
        **BASE_LAYOUT,
        margin={"l": 205, "r": 24, "t": 16, "b": 44},
        xaxis={
            "gridcolor": "#E4E7EC",
            "zeroline": True,
            "zerolinecolor": "#11181C",
            "title": "SHAP Impact on Predicted Waste (Tonnes)",
        },
        yaxis={"showgrid": False},
        height=340,
    )
    return _to_dict(fig)


def build_simulation_chart(stage_breakdown: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Baseline vs. post-intervention grouped bar chart by Indian supply-chain stage."""
    stages = [row["stage"] for row in stage_breakdown]
    baseline = [row["baseline_tonnes"] for row in stage_breakdown]
    projected = [row["projected_tonnes"] for row in stage_breakdown]

    fig = go.Figure()
    fig.add_trace(
        go.Bar(
            name="Baseline Annual Waste",
            x=stages,
            y=baseline,
            marker_color="#64748B",
        )
    )
    fig.add_trace(
        go.Bar(
            name="Post-Intervention Projected Waste",
            x=stages,
            y=projected,
            marker_color="#15803D",
        )
    )
    fig.update_layout(
        **BASE_LAYOUT,
        barmode="group",
        legend={"orientation": "h", "y": 1.14, "x": 0},
        xaxis={"showgrid": False, "tickangle": -14},
        yaxis={"gridcolor": "#E4E7EC", "title": "Annual Tonnes"},
        height=350,
    )
    return _to_dict(fig)


def build_uploaded_summary_chart(df: pd.DataFrame) -> Dict[str, Any]:
    """Summarize an uploaded CSV dataset by food category."""
    grouped = (
        df.groupby("food_category", as_index=False)["food_waste_tonnes"]
        .sum()
        .sort_values("food_waste_tonnes", ascending=False)
    )
    fig = go.Figure(
        go.Bar(
            x=grouped["food_category"].tolist(),
            y=grouped["food_waste_tonnes"].round(2).tolist(),
            marker_color="#0F766E",
        )
    )
    fig.update_layout(
        **BASE_LAYOUT,
        xaxis={"showgrid": False, "tickangle": -16},
        yaxis={"gridcolor": "#E4E7EC", "title": "Uploaded Waste (Tonnes)"},
        height=300,
    )
    return _to_dict(fig)
