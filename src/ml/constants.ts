export const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
] as const;

export const REGIONS = [
  'North',
  'South',
  'East',
  'West',
  'Central',
  'Northeast',
] as const;

export const STATE_REGION_MAP: Record<IndianState, Region> = {
  'Andhra Pradesh': 'South',
  'Arunachal Pradesh': 'Northeast',
  Assam: 'Northeast',
  Bihar: 'East',
  Chhattisgarh: 'Central',
  Goa: 'West',
  Gujarat: 'West',
  Haryana: 'North',
  'Himachal Pradesh': 'North',
  Jharkhand: 'East',
  Karnataka: 'South',
  Kerala: 'South',
  'Madhya Pradesh': 'Central',
  Maharashtra: 'West',
  Manipur: 'Northeast',
  Meghalaya: 'Northeast',
  Mizoram: 'Northeast',
  Nagaland: 'Northeast',
  Odisha: 'East',
  Punjab: 'North',
  Rajasthan: 'North',
  Sikkim: 'Northeast',
  'Tamil Nadu': 'South',
  Telangana: 'South',
  Tripura: 'Northeast',
  'Uttar Pradesh': 'North',
  Uttarakhand: 'North',
  'West Bengal': 'East',
};

export const URBAN_TIERS = [
  'Tier 1 Metro',
  'Tier 2 Urban',
  'Tier 3 / Rural',
] as const;

export const FOOD_CATEGORIES = [
  'Cereals',
  'Cooked & Prepared',
  'Dairy',
  'Fisheries & Meat',
  'Fruits',
  'Pulses',
  'Vegetables',
] as const;

export const SUPPLY_CHAIN_STAGES = [
  'Post-Harvest',
  'Cold Storage & Transit',
  'Retail & Mandi',
  'Household',
  'Hospitality & Weddings',
] as const;

export const SEASONS = ['Winter', 'Summer', 'Monsoon', 'Post-Monsoon'] as const;

export const UPSTREAM_STAGES = new Set<string>([
  'Post-Harvest',
  'Cold Storage & Transit',
]);

export type IndianState = (typeof INDIAN_STATES)[number];
export type Region = (typeof REGIONS)[number];
export type UrbanTier = (typeof URBAN_TIERS)[number];
export type FoodCategory = (typeof FOOD_CATEGORIES)[number];
export type SupplyChainStage = (typeof SUPPLY_CHAIN_STAGES)[number];
export type Season = (typeof SEASONS)[number];

/** Empirical INR Lakhs per tonne & tCO2e per tonne derived from indian_state_food_waste_20000.csv */
export const CATEGORY_FACTORS: Record<
  FoodCategory,
  {
    inrLakhsPerTonne: number;
    inrPerTonne: number;
    co2PerTonne: number;
    perishability: number;
  }
> = {
  Cereals: {
    inrLakhsPerTonne: 0.3193,
    inrPerTonne: 31_930,
    co2PerTonne: 2.7,
    perishability: 0.55,
  },
  'Cooked & Prepared': {
    inrLakhsPerTonne: 1.3136,
    inrPerTonne: 131_360,
    co2PerTonne: 3.8,
    perishability: 1.35,
  },
  Dairy: {
    inrLakhsPerTonne: 0.6164,
    inrPerTonne: 61_640,
    co2PerTonne: 3.2,
    perishability: 1.45,
  },
  'Fisheries & Meat': {
    inrLakhsPerTonne: 2.5101,
    inrPerTonne: 251_010,
    co2PerTonne: 7.5,
    perishability: 1.55,
  },
  Fruits: {
    inrLakhsPerTonne: 0.5481,
    inrPerTonne: 54_810,
    co2PerTonne: 1.8,
    perishability: 1.35,
  },
  Pulses: {
    inrLakhsPerTonne: 1.004,
    inrPerTonne: 100_400,
    co2PerTonne: 2.1,
    perishability: 0.5,
  },
  Vegetables: {
    inrLakhsPerTonne: 0.274,
    inrPerTonne: 27_400,
    co2PerTonne: 2.0,
    perishability: 1.3,
  },
};

export function monthToSeason(month: number): Season {
  if (month === 12 || month === 1 || month === 2) return 'Winter';
  if (month >= 3 && month <= 5) return 'Summer';
  if (month >= 6 && month <= 9) return 'Monsoon';
  return 'Post-Monsoon';
}

export interface FoodWasteRecord {
  record_id: string;
  date: string;
  year: number;
  month: number;
  season: Season;
  state: IndianState;
  region: Region;
  district_tier: UrbanTier;
  population_lakhs: number;
  urbanization_pct: number;
  per_capita_income_inr: number;
  food_category: FoodCategory;
  supply_chain_stage: SupplyChainStage;
  waste_type: 'Upstream Food Loss' | 'Downstream Food Waste';
  cold_storage_capacity_mt: number;
  cold_storage_deficit_pct: number;
  avg_transit_hours: number;
  avg_temp_c: number;
  rainfall_mm: number;
  festival_wedding_peak: number;
  total_food_handled_tonnes: number;
  waste_percentage: number;
  food_waste_tonnes: number;
  economic_loss_inr_lakhs: number;
  economic_loss_inr: number;
  co2_equivalent_tonnes: number;
}

export interface EngineeredRecord extends FoodWasteRecord {
  month_sin: number;
  month_cos: number;
  prev_month_waste: number;
}

export interface ModelBenchmark {
  model_name: string;
  rmse: number;
  mae: number;
  r2: number;
}

export interface ShapContribution {
  feature: string;
  shap_value: number;
  feature_value: number;
}

export interface PredictionInput {
  state: IndianState;
  region?: Region;
  district_tier: UrbanTier;
  food_category: FoodCategory;
  supply_chain_stage: SupplyChainStage;
  year: number;
  month: number;
  total_food_handled_tonnes: number;
  cold_storage_capacity_mt: number;
  cold_storage_deficit_pct: number;
  avg_transit_hours: number;
  avg_temp_c: number;
  rainfall_mm: number;
  festival_wedding_peak: number;
  prev_month_waste?: number;
}

export interface PredictionResult {
  predicted_waste_tonnes: number;
  predicted_economic_loss_inr_lakhs: number;
  predicted_economic_loss_inr: number;
  predicted_co2_tonnes: number;
  cold_storage_deficit_pct: number;
  model_name: string;
  expected_base_value: number;
  shap_contributions: ShapContribution[];
}

export interface SimulationInput {
  cold_storage_expansion_pct: number;
  surplus_redistribution_pct: number;
  state_filter: string;
  region_filter: string;
  category_filter: string;
  save_scenario?: boolean;
  scenario_name?: string;
}

export interface StageSimulationBreakdown {
  stage: string;
  baseline_tonnes: number;
  projected_tonnes: number;
  saved_tonnes: number;
  saved_inr_lakhs: number;
  saved_inr: number;
  saved_co2: number;
}

export interface SimulationResult {
  baseline_waste_tonnes: number;
  projected_waste_tonnes: number;
  food_saved_tonnes: number;
  reduction_pct: number;
  economic_saved_inr_lakhs: number;
  economic_saved_inr: number;
  co2_saved_tonnes: number;
  stage_breakdown: StageSimulationBreakdown[];
}

export interface PlotlyFigureJson {
  data: Record<string, unknown>[];
  layout: Record<string, unknown>;
}
