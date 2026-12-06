-- SQLite schema for Food Waste Prediction & Analysis Platform (India 20,000-Row Edition)

CREATE TABLE IF NOT EXISTS food_waste_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    record_id TEXT NOT NULL UNIQUE,
    date TEXT NOT NULL,
    year INTEGER NOT NULL,
    month INTEGER NOT NULL,
    season TEXT NOT NULL,
    state TEXT NOT NULL,
    region TEXT NOT NULL,
    district_tier TEXT NOT NULL,
    population_lakhs REAL NOT NULL,
    urbanization_pct REAL NOT NULL,
    per_capita_income_inr REAL NOT NULL,
    food_category TEXT NOT NULL,
    supply_chain_stage TEXT NOT NULL,
    waste_type TEXT NOT NULL,
    cold_storage_capacity_mt REAL NOT NULL,
    cold_storage_deficit_pct REAL NOT NULL,
    avg_transit_hours REAL NOT NULL,
    avg_temp_c REAL NOT NULL,
    rainfall_mm REAL NOT NULL,
    festival_wedding_peak INTEGER NOT NULL,
    total_food_handled_tonnes REAL NOT NULL,
    waste_percentage REAL NOT NULL,
    food_waste_tonnes REAL NOT NULL,
    economic_loss_inr_lakhs REAL NOT NULL,
    co2_equivalent_tonnes REAL NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_fwr_state ON food_waste_records (state);
CREATE INDEX IF NOT EXISTS idx_fwr_region ON food_waste_records (region);
CREATE INDEX IF NOT EXISTS idx_fwr_year ON food_waste_records (year);
CREATE INDEX IF NOT EXISTS idx_fwr_category ON food_waste_records (food_category);
CREATE INDEX IF NOT EXISTS idx_fwr_stage ON food_waste_records (supply_chain_stage);
CREATE INDEX IF NOT EXISTS idx_fwr_season ON food_waste_records (season);

CREATE TABLE IF NOT EXISTS prediction_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    state TEXT NOT NULL,
    region TEXT NOT NULL,
    district_tier TEXT NOT NULL,
    food_category TEXT NOT NULL,
    supply_chain_stage TEXT NOT NULL,
    year INTEGER NOT NULL,
    month INTEGER NOT NULL,
    total_food_handled_tonnes REAL NOT NULL,
    cold_storage_capacity_mt REAL NOT NULL,
    cold_storage_deficit_pct REAL NOT NULL,
    avg_transit_hours REAL NOT NULL,
    avg_temp_c REAL NOT NULL,
    rainfall_mm REAL NOT NULL,
    festival_wedding_peak INTEGER NOT NULL,
    predicted_waste_tonnes REAL NOT NULL,
    predicted_economic_loss_inr_lakhs REAL NOT NULL,
    predicted_economic_loss_inr REAL NOT NULL,
    predicted_co2_tonnes REAL NOT NULL,
    model_name TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_prediction_logs_created_at
    ON prediction_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_prediction_logs_state
    ON prediction_logs (state);

CREATE TABLE IF NOT EXISTS simulation_scenarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    scenario_name TEXT NOT NULL,
    cold_storage_expansion_pct REAL NOT NULL,
    surplus_redistribution_pct REAL NOT NULL,
    region_filter TEXT NOT NULL DEFAULT 'All',
    category_filter TEXT NOT NULL DEFAULT 'All',
    baseline_waste_tonnes REAL NOT NULL,
    projected_waste_tonnes REAL NOT NULL,
    food_saved_tonnes REAL NOT NULL,
    economic_saved_inr REAL NOT NULL,
    co2_saved_tonnes REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS uploaded_datasets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    uploaded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    filename TEXT NOT NULL,
    row_count INTEGER NOT NULL,
    total_waste_tonnes REAL NOT NULL,
    total_economic_loss_inr REAL NOT NULL,
    total_co2_tonnes REAL NOT NULL,
    top_region TEXT NOT NULL,
    top_category TEXT NOT NULL
);
