import type {
  FoodWasteRecord,
  ModelBenchmark,
  PlotlyFigureJson,
  ShapContribution,
  StageSimulationBreakdown,
} from '../ml/constants.ts';
import type { DatasetColumnSpec, DatasetSummary } from '../dataset.ts';

export interface DashboardPayload {
  filters: {
    year: string;
    region: string;
    state: string;
    years: number[];
    regions: string[];
    states: string[];
  };
  kpis: {
    total_waste_tonnes: number;
    total_economic_loss_inr: number;
    total_economic_loss_inr_lakhs: number;
    total_co2_tonnes: number;
    record_count: number;
    database_record_count: number;
    best_model: string;
    best_r2: number;
    best_rmse: number;
  };
  benchmarks: ModelBenchmark[];
  train_rows: number;
  test_rows: number;
  charts: {
    regional_overview: PlotlyFigureJson;
    category_loss: PlotlyFigureJson;
  };
}

export interface AnalyticsPayload {
  stats: {
    temp_corr: number;
    precip_corr: number;
    holiday_lift_pct: number;
    upstream_share_pct: number;
    downstream_share_pct: number;
  };
  charts: {
    upstream_downstream: PlotlyFigureJson;
    seasonal_climate: PlotlyFigureJson;
    holiday_spike: PlotlyFigureJson;
  };
}

export interface PredictResponsePayload {
  record_id: number;
  predicted_waste_tonnes: number;
  predicted_economic_loss_inr_lakhs: number;
  predicted_economic_loss_inr: number;
  predicted_co2_tonnes: number;
  cold_storage_deficit_pct: number;
  model_name: string;
  expected_base_value: number;
  shap_contributions: ShapContribution[];
  shap_chart: PlotlyFigureJson;
}

export interface SimulateResponsePayload {
  baseline_waste_tonnes: number;
  projected_waste_tonnes: number;
  food_saved_tonnes: number;
  reduction_pct: number;
  economic_saved_inr_lakhs: number;
  economic_saved_inr: number;
  co2_saved_tonnes: number;
  stage_breakdown: StageSimulationBreakdown[];
  comparison_chart: PlotlyFigureJson;
  saved_scenario_id: number | null;
}

export interface SavedScenarioRow {
  id: number;
  created_at: string;
  scenario_name: string;
  cold_storage_expansion_pct: number;
  surplus_redistribution_pct: number;
  region_filter: string;
  category_filter: string;
  baseline_waste_tonnes: number;
  projected_waste_tonnes: number;
  food_saved_tonnes: number;
  economic_saved_inr: number;
  co2_saved_tonnes: number;
}

export interface PredictionHistoryRow {
  id: number;
  created_at: string;
  state: string;
  region: string;
  district_tier: string;
  food_category: string;
  supply_chain_stage: string;
  year: number;
  month: number;
  total_food_handled_tonnes: number;
  cold_storage_capacity_mt: number;
  cold_storage_deficit_pct: number;
  avg_transit_hours: number;
  avg_temp_c: number;
  rainfall_mm: number;
  festival_wedding_peak: number;
  predicted_waste_tonnes: number;
  predicted_economic_loss_inr_lakhs: number;
  predicted_economic_loss_inr: number;
  predicted_co2_tonnes: number;
  model_name: string;
}

export interface UploadAnalysisPayload {
  upload_id: number;
  filename: string;
  row_count: number;
  total_waste_tonnes: number;
  total_economic_loss_inr: number;
  total_co2_tonnes: number;
  top_region: string;
  top_category: string;
  chart: PlotlyFigureJson;
}

export interface DatasetPagePayload {
  summary: DatasetSummary;
  schema: DatasetColumnSpec[];
  filters: {
    states: string[];
    regions: string[];
    categories: string[];
    stages: string[];
    years: number[];
    seasons: string[];
  };
  pagination: {
    page: number;
    limit: number;
    total_filtered: number;
    total_pages: number;
  };
  rows: FoodWasteRecord[];
}
