import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeUploadedCsv,
  chronologicalSplit,
  loadDatasetRecords,
  runPolicySimulation,
  sanitizeCsvCell,
  trainFoodWasteEngine,
} from './engine.ts';
import { computeDatasetSummary, DATASET_SCHEMA } from '../dataset.ts';

test('dataset module loads exact 20,000 rows and 28 Indian states from indian_state_food_waste_20000.csv', () => {
  const rows = loadDatasetRecords();
  assert.equal(rows.length, 20_000, 'Expected exact 20,000 rows from user dataset');

  const summary = computeDatasetSummary(rows);
  assert.equal(summary.state_count, 28);
  assert.equal(summary.region_count, 6);
  assert.equal(summary.category_count, 7);
  assert.equal(summary.stage_count, 5);
  assert.equal(summary.column_count, DATASET_SCHEMA.length);
  assert.equal(summary.year_range, '2020–2026');
  assert.ok(summary.total_waste_tonnes > 1_700_000);
  assert.ok(summary.total_economic_loss_inr_lakhs > 1_100_000);
});

test('chronological split separates 14,272 train (2020-2024) and 5,728 test (2025-2026) rows', () => {
  const rows = loadDatasetRecords();
  const { train, test: testRows } = chronologicalSplit(rows);

  assert.equal(train.length, 14_272);
  assert.equal(testRows.length, 5_728);
  assert.ok(train.every((r) => r.year >= 2020 && r.year <= 2024));
  assert.ok(testRows.every((r) => r.year >= 2025 && r.year <= 2026));
});

test('ML engine trains 4 models on 20,000 Indian rows with strong holdout R2 and SHAP attribution', () => {
  const engine = trainFoodWasteEngine();
  assert.equal(engine.benchmarks.length, 4);
  assert.ok(
    engine.benchmarks[0].r2 > 0.85,
    `Expected best holdout R2 > 0.85, got ${engine.benchmarks[0].r2}`
  );

  const pred = engine.predict({
    state: 'Maharashtra',
    district_tier: 'Tier 1 Metro',
    food_category: 'Vegetables',
    supply_chain_stage: 'Cold Storage & Transit',
    year: 2026,
    month: 7,
    total_food_handled_tonnes: 950,
    cold_storage_capacity_mt: 18500,
    cold_storage_deficit_pct: 48.5,
    avg_transit_hours: 26,
    avg_temp_c: 30.2,
    rainfall_mm: 285,
    festival_wedding_peak: 1,
    prev_month_waste: 140,
  });

  assert.ok(pred.predicted_waste_tonnes > 0);
  assert.ok(pred.predicted_economic_loss_inr_lakhs > 0);
  assert.ok(pred.predicted_economic_loss_inr > 0);
  assert.ok(pred.predicted_co2_tonnes > 0);
  assert.ok(pred.shap_contributions.length >= 3);
});

test('policy simulator calculates 2026 INR and CO2 savings across Indian stages', () => {
  const rows = loadDatasetRecords();
  const zero = runPolicySimulation(rows, {
    cold_storage_expansion_pct: 0,
    surplus_redistribution_pct: 0,
    state_filter: 'All',
    region_filter: 'All',
    category_filter: 'All',
  });
  assert.equal(zero.food_saved_tonnes, 0);

  const active = runPolicySimulation(rows, {
    cold_storage_expansion_pct: 30,
    surplus_redistribution_pct: 25,
    state_filter: 'Maharashtra',
    region_filter: 'All',
    category_filter: 'All',
  });
  assert.ok(active.food_saved_tonnes > 0);
  assert.ok(active.economic_saved_inr_lakhs > 0);
  assert.ok(active.co2_saved_tonnes > 0);
  assert.equal(active.stage_breakdown.length, 5);
});

test('CSV upload analyzer handles user Indian CSV columns and sanitizes spreadsheet formula injection', () => {
  const sample = [
    'state,food_category,food_waste_tonnes,economic_loss_inr_lakhs,co2_equivalent_tonnes',
    'Maharashtra,Vegetables,120.5,33.02,241.0',
    'Andhra Pradesh,Fruits,84.2,46.15,151.5',
  ].join('\n');

  const summary = analyzeUploadedCsv(sample);
  assert.equal(summary.row_count, 2);
  assert.equal(summary.top_region, 'Maharashtra');
  assert.equal(summary.top_category, 'Vegetables');
  assert.ok(summary.total_economic_loss_inr > 7_900_000);
  assert.equal(sanitizeCsvCell('=CMD|calc'), "'=CMD|calc");
});
