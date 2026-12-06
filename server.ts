import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createServer as createViteServer } from 'vite';
import {
  FOOD_CATEGORIES,
  FoodCategory,
  FoodWasteRecord,
  INDIAN_STATES,
  IndianState,
  PredictionInput,
  REGIONS,
  Region,
  SEASONS,
  Season,
  STATE_REGION_MAP,
  SUPPLY_CHAIN_STAGES,
  SupplyChainStage,
  URBAN_TIERS,
  UrbanTier,
} from './src/ml/constants.ts';
import {
  computeDatasetSummary,
  DATASET_FILENAME,
  DATASET_SCHEMA,
  loadIndianDatasetFromCsv,
  resolveDatasetCsvPath,
} from './src/dataset.ts';
import {
  analyzeUploadedCsv,
  pearsonCorrelation,
  sanitizeCsvCell,
  trainFoodWasteEngine,
} from './src/ml/engine.ts';
import {
  buildCategoryLossChart,
  buildHolidaySpikeChart,
  buildRegionalOverviewChart,
  buildSeasonalClimateChart,
  buildShapBarChart,
  buildSimulationChart,
  buildUploadedSummaryChart,
  buildUpstreamDownstreamChart,
} from './src/ml/charts.ts';

const PORT = 3000;
const DB_PATH = path.resolve(
  process.cwd(),
  'food-waste-web-platform/database/food_waste_india_20000.db'
);

const ALLOWED_STATES = new Set<string>(INDIAN_STATES);
const ALLOWED_REGIONS = new Set<string>(REGIONS);
const ALLOWED_TIERS = new Set<string>(URBAN_TIERS);
const ALLOWED_CATEGORIES = new Set<string>(FOOD_CATEGORIES);
const ALLOWED_STAGES = new Set<string>(SUPPLY_CHAIN_STAGES);
const ALLOWED_SEASONS = new Set<string>(SEASONS);

function initDatabase(): DatabaseSync {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(`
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

    CREATE INDEX IF NOT EXISTS idx_pred_created ON prediction_logs (created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_pred_state ON prediction_logs (state);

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
  `);
  return db;
}

function hydrateDatasetInSqlite(db: DatabaseSync): FoodWasteRecord[] {
  const countRow = db
    .prepare('SELECT COUNT(*) as cnt FROM food_waste_records')
    .get() as { cnt: number };

  if (countRow.cnt < 20_000) {
    const csvRows = loadIndianDatasetFromCsv();
    db.exec('DELETE FROM food_waste_records');

    const insert = db.prepare(`
      INSERT INTO food_waste_records (
        record_id, date, year, month, season, state, region, district_tier,
        population_lakhs, urbanization_pct, per_capita_income_inr,
        food_category, supply_chain_stage, waste_type,
        cold_storage_capacity_mt, cold_storage_deficit_pct, avg_transit_hours,
        avg_temp_c, rainfall_mm, festival_wedding_peak,
        total_food_handled_tonnes, waste_percentage, food_waste_tonnes,
        economic_loss_inr_lakhs, co2_equivalent_tonnes
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?,
        ?, ?
      )
    `);

    db.exec('BEGIN TRANSACTION');
    try {
      for (const r of csvRows) {
        insert.run(
          r.record_id,
          r.date,
          r.year,
          r.month,
          r.season,
          r.state,
          r.region,
          r.district_tier,
          r.population_lakhs,
          r.urbanization_pct,
          r.per_capita_income_inr,
          r.food_category,
          r.supply_chain_stage,
          r.waste_type,
          r.cold_storage_capacity_mt,
          r.cold_storage_deficit_pct,
          r.avg_transit_hours,
          r.avg_temp_c,
          r.rainfall_mm,
          r.festival_wedding_peak,
          r.total_food_handled_tonnes,
          r.waste_percentage,
          r.food_waste_tonnes,
          r.economic_loss_inr_lakhs,
          r.co2_equivalent_tonnes
        );
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  const stored = db
    .prepare(
      `SELECT
         record_id, date, year, month, season, state, region, district_tier,
         population_lakhs, urbanization_pct, per_capita_income_inr,
         food_category, supply_chain_stage, waste_type,
         cold_storage_capacity_mt, cold_storage_deficit_pct, avg_transit_hours,
         avg_temp_c, rainfall_mm, festival_wedding_peak,
         total_food_handled_tonnes, waste_percentage, food_waste_tonnes,
         economic_loss_inr_lakhs, co2_equivalent_tonnes
       FROM food_waste_records
       ORDER BY id ASC`
    )
    .all() as Array<Omit<FoodWasteRecord, 'economic_loss_inr'>>;

  return stored.map((r) => ({
    ...r,
    season: r.season as Season,
    state: r.state as IndianState,
    region: r.region as Region,
    district_tier: r.district_tier as UrbanTier,
    food_category: r.food_category as FoodCategory,
    supply_chain_stage: r.supply_chain_stage as SupplyChainStage,
    waste_type:
      r.waste_type === 'Upstream Food Loss'
        ? 'Upstream Food Loss'
        : 'Downstream Food Waste',
    economic_loss_inr: Math.round(r.economic_loss_inr_lakhs * 100_000),
  }));
}

function seedInitialPredictionsIfEmpty(
  db: DatabaseSync,
  predictFn: (input: PredictionInput) => ReturnType<ReturnType<typeof trainFoodWasteEngine>['predict']>
): void {
  const row = db
    .prepare('SELECT COUNT(*) as cnt FROM prediction_logs')
    .get() as { cnt: number };
  if (row.cnt > 0) return;

  const samples: PredictionInput[] = [
    {
      state: 'Maharashtra',
      district_tier: 'Tier 1 Metro',
      food_category: 'Vegetables',
      supply_chain_stage: 'Cold Storage & Transit',
      year: 2026,
      month: 7,
      total_food_handled_tonnes: 1120,
      cold_storage_capacity_mt: 18500,
      cold_storage_deficit_pct: 48.0,
      avg_transit_hours: 24.5,
      avg_temp_c: 30.2,
      rainfall_mm: 320,
      festival_wedding_peak: 0,
      prev_month_waste: 158,
    },
    {
      state: 'Uttar Pradesh',
      district_tier: 'Tier 3 / Rural',
      food_category: 'Cereals',
      supply_chain_stage: 'Post-Harvest',
      year: 2026,
      month: 5,
      total_food_handled_tonnes: 1450,
      cold_storage_capacity_mt: 24000,
      cold_storage_deficit_pct: 52.0,
      avg_transit_hours: 34.0,
      avg_temp_c: 36.4,
      rainfall_mm: 24,
      festival_wedding_peak: 0,
      prev_month_waste: 132,
    },
    {
      state: 'Karnataka',
      district_tier: 'Tier 1 Metro',
      food_category: 'Cooked & Prepared',
      supply_chain_stage: 'Hospitality & Weddings',
      year: 2026,
      month: 11,
      total_food_handled_tonnes: 420,
      cold_storage_capacity_mt: 21500,
      cold_storage_deficit_pct: 22.0,
      avg_transit_hours: 3.5,
      avg_temp_c: 25.1,
      rainfall_mm: 55,
      festival_wedding_peak: 1,
      prev_month_waste: 76,
    },
  ];

  const insert = db.prepare(`
    INSERT INTO prediction_logs (
      state, region, district_tier, food_category, supply_chain_stage,
      year, month, total_food_handled_tonnes, cold_storage_capacity_mt,
      cold_storage_deficit_pct, avg_transit_hours, avg_temp_c, rainfall_mm,
      festival_wedding_peak, predicted_waste_tonnes,
      predicted_economic_loss_inr_lakhs, predicted_economic_loss_inr,
      predicted_co2_tonnes, model_name
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const sample of samples) {
    const res = predictFn(sample);
    insert.run(
      sample.state,
      STATE_REGION_MAP[sample.state],
      sample.district_tier,
      sample.food_category,
      sample.supply_chain_stage,
      sample.year,
      sample.month,
      sample.total_food_handled_tonnes,
      sample.cold_storage_capacity_mt,
      sample.cold_storage_deficit_pct,
      sample.avg_transit_hours,
      sample.avg_temp_c,
      sample.rainfall_mm,
      sample.festival_wedding_peak,
      res.predicted_waste_tonnes,
      res.predicted_economic_loss_inr_lakhs,
      res.predicted_economic_loss_inr,
      res.predicted_co2_tonnes,
      res.model_name
    );
  }
}

function validatePredictionInput(body: Record<string, unknown>): PredictionInput {
  const state = String(body.state ?? '');
  const district_tier = String(body.district_tier ?? '');
  const food_category = String(body.food_category ?? '');
  const supply_chain_stage = String(body.supply_chain_stage ?? '');
  const year = Number(body.year);
  const month = Number(body.month);
  const total_food_handled_tonnes = Number(body.total_food_handled_tonnes);
  const cold_storage_capacity_mt = Number(body.cold_storage_capacity_mt);
  const cold_storage_deficit_pct = Number(body.cold_storage_deficit_pct);
  const avg_transit_hours = Number(body.avg_transit_hours);
  const avg_temp_c = Number(body.avg_temp_c);
  const rainfall_mm = Number(body.rainfall_mm);
  const festival_wedding_peak = Number(body.festival_wedding_peak);
  const prevRaw =
    body.prev_month_waste !== undefined && body.prev_month_waste !== ''
      ? Number(body.prev_month_waste)
      : undefined;

  if (!ALLOWED_STATES.has(state)) {
    throw new Error(`Invalid Indian state: ${state}`);
  }
  if (!ALLOWED_TIERS.has(district_tier)) {
    throw new Error(`Invalid district tier: ${district_tier}`);
  }
  if (!ALLOWED_CATEGORIES.has(food_category)) {
    throw new Error(`Invalid food category: ${food_category}`);
  }
  if (!ALLOWED_STAGES.has(supply_chain_stage)) {
    throw new Error(`Invalid supply-chain stage: ${supply_chain_stage}`);
  }
  if (!Number.isInteger(year) || year < 2020 || year > 2035) {
    throw new Error('Year must be an integer between 2020 and 2035.');
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error('Month must be an integer between 1 and 12.');
  }
  if (!Number.isFinite(total_food_handled_tonnes) || total_food_handled_tonnes < 5 || total_food_handled_tonnes > 25_000) {
    throw new Error('Total food handled must be between 5 and 25,000 tonnes.');
  }
  if (!Number.isFinite(cold_storage_capacity_mt) || cold_storage_capacity_mt < 10 || cold_storage_capacity_mt > 150_000) {
    throw new Error('Cold storage capacity must be between 10 and 150,000 MT.');
  }
  if (!Number.isFinite(cold_storage_deficit_pct) || cold_storage_deficit_pct < 0 || cold_storage_deficit_pct > 100) {
    throw new Error('Cold storage deficit must be between 0% and 100%.');
  }
  if (!Number.isFinite(avg_transit_hours) || avg_transit_hours < 0.2 || avg_transit_hours > 120) {
    throw new Error('Average transit hours must be between 0.2 and 120 hours.');
  }
  if (!Number.isFinite(avg_temp_c) || avg_temp_c < -10 || avg_temp_c > 52) {
    throw new Error('Average temperature must be between -10°C and 52°C.');
  }
  if (!Number.isFinite(rainfall_mm) || rainfall_mm < 0 || rainfall_mm > 1500) {
    throw new Error('Rainfall must be between 0 and 1,500 mm.');
  }
  if (festival_wedding_peak !== 0 && festival_wedding_peak !== 1) {
    throw new Error('Festival/wedding peak must be 0 or 1.');
  }
  if (prevRaw !== undefined && (!Number.isFinite(prevRaw) || prevRaw < 0 || prevRaw > 15_000)) {
    throw new Error('Previous month waste must be between 0 and 15,000 tonnes.');
  }

  return {
    state: state as IndianState,
    region: STATE_REGION_MAP[state as IndianState],
    district_tier: district_tier as UrbanTier,
    food_category: food_category as FoodCategory,
    supply_chain_stage: supply_chain_stage as SupplyChainStage,
    year,
    month,
    total_food_handled_tonnes,
    cold_storage_capacity_mt,
    cold_storage_deficit_pct,
    avg_transit_hours,
    avg_temp_c,
    rainfall_mm,
    festival_wedding_peak,
    prev_month_waste: prevRaw,
  };
}

async function startServer(): Promise<void> {
  const db = initDatabase();
  const dbRecords = hydrateDatasetInSqlite(db);
  const datasetSummary = computeDatasetSummary(dbRecords);
  const engine = trainFoodWasteEngine(dbRecords);
  seedInitialPredictionsIfEmpty(db, engine.predict);

  const app = express();
  app.use(express.json({ limit: '6mb' }));
  app.use(express.text({ type: 'text/csv', limit: '6mb' }));

  const years = Array.from(new Set(engine.records.map((r) => r.year))).sort();

  // Dedicated Dataset Block API (live paginated SQLite queries across all 20,000 rows)
  app.get('/api/dataset', (req, res) => {
    const pageRaw = Number(req.query.page ?? 1);
    const limitRaw = Number(req.query.limit ?? 25);
    const page = Number.isInteger(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
    const limit =
      Number.isInteger(limitRaw) && limitRaw >= 10 && limitRaw <= 100
        ? limitRaw
        : 25;

    const stateParam = String(req.query.state ?? 'All');
    const regionParam = String(req.query.region ?? 'All');
    const categoryParam = String(req.query.food_category ?? 'All');
    const stageParam = String(req.query.supply_chain_stage ?? 'All');
    const yearParam = String(req.query.year ?? 'All');
    const seasonParam = String(req.query.season ?? 'All');
    const searchParam = String(req.query.q ?? '').trim();

    const whereClauses: string[] = [];
    const params: Array<string | number> = [];

    if (stateParam !== 'All' && ALLOWED_STATES.has(stateParam)) {
      whereClauses.push('state = ?');
      params.push(stateParam);
    }
    if (regionParam !== 'All' && ALLOWED_REGIONS.has(regionParam)) {
      whereClauses.push('region = ?');
      params.push(regionParam);
    }
    if (categoryParam !== 'All' && ALLOWED_CATEGORIES.has(categoryParam)) {
      whereClauses.push('food_category = ?');
      params.push(categoryParam);
    }
    if (stageParam !== 'All' && ALLOWED_STAGES.has(stageParam)) {
      whereClauses.push('supply_chain_stage = ?');
      params.push(stageParam);
    }
    if (yearParam !== 'All' && /^\d{4}$/.test(yearParam)) {
      whereClauses.push('year = ?');
      params.push(Number(yearParam));
    }
    if (seasonParam !== 'All' && ALLOWED_SEASONS.has(seasonParam)) {
      whereClauses.push('season = ?');
      params.push(seasonParam);
    }
    if (searchParam.length > 0) {
      whereClauses.push(
        '(record_id LIKE ? OR state LIKE ? OR food_category LIKE ? OR supply_chain_stage LIKE ?)'
      );
      const pattern = `%${searchParam}%`;
      params.push(pattern, pattern, pattern, pattern);
    }

    const whereSql =
      whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const countResult = db
      .prepare(`SELECT COUNT(*) as cnt FROM food_waste_records ${whereSql}`)
      .get(...params) as { cnt: number };

    const totalFiltered = countResult.cnt;
    const totalPages = Math.max(1, Math.ceil(totalFiltered / limit));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * limit;

    const rawRows = db
      .prepare(
        `SELECT
           record_id, date, year, month, season, state, region, district_tier,
           population_lakhs, urbanization_pct, per_capita_income_inr,
           food_category, supply_chain_stage, waste_type,
           cold_storage_capacity_mt, cold_storage_deficit_pct, avg_transit_hours,
           avg_temp_c, rainfall_mm, festival_wedding_peak,
           total_food_handled_tonnes, waste_percentage, food_waste_tonnes,
           economic_loss_inr_lakhs, co2_equivalent_tonnes
         FROM food_waste_records
         ${whereSql}
         ORDER BY id ASC
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset) as Array<Omit<FoodWasteRecord, 'economic_loss_inr'>>;

    const rows: FoodWasteRecord[] = rawRows.map((r) => ({
      ...r,
      season: r.season as Season,
      state: r.state as IndianState,
      region: r.region as Region,
      district_tier: r.district_tier as UrbanTier,
      food_category: r.food_category as FoodCategory,
      supply_chain_stage: r.supply_chain_stage as SupplyChainStage,
      waste_type:
        r.waste_type === 'Upstream Food Loss'
          ? 'Upstream Food Loss'
          : 'Downstream Food Waste',
      economic_loss_inr: Math.round(r.economic_loss_inr_lakhs * 100_000),
    }));

    res.json({
      summary: datasetSummary,
      schema: DATASET_SCHEMA,
      filters: {
        states: [...INDIAN_STATES],
        regions: [...REGIONS],
        categories: [...FOOD_CATEGORIES],
        stages: [...SUPPLY_CHAIN_STAGES],
        years,
        seasons: [...SEASONS],
      },
      pagination: {
        page: safePage,
        limit,
        total_filtered: totalFiltered,
        total_pages: totalPages,
      },
      rows,
    });
  });

  app.get('/api/dataset/download', (_req, res) => {
    const csvPath = resolveDatasetCsvPath();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${DATASET_FILENAME}"`
    );
    res.sendFile(csvPath);
  });

  app.get('/api/dashboard', (req, res) => {
    const yearParam = String(req.query.year ?? 'All');
    const regionParam = String(req.query.region ?? 'All');
    const stateParam = String(req.query.state ?? 'All');

    const filtered = engine.records.filter((r) => {
      if (yearParam !== 'All' && String(r.year) !== yearParam) return false;
      if (regionParam !== 'All' && r.region !== regionParam) return false;
      if (stateParam !== 'All' && r.state !== stateParam) return false;
      return true;
    });

    const activeRows = filtered.length > 0 ? filtered : engine.records;
    let totalWaste = 0;
    let totalLossLakhs = 0;
    let totalCo2 = 0;
    for (const r of activeRows) {
      totalWaste += r.food_waste_tonnes;
      totalLossLakhs += r.economic_loss_inr_lakhs;
      totalCo2 += r.co2_equivalent_tonnes;
    }

    const dbCount = (
      db
        .prepare('SELECT COUNT(*) as cnt FROM food_waste_records')
        .get() as { cnt: number }
    ).cnt;

    res.json({
      filters: {
        year: yearParam,
        region: regionParam,
        state: stateParam,
        years,
        regions: [...REGIONS],
        states: [...INDIAN_STATES],
      },
      kpis: {
        total_waste_tonnes: Math.round(totalWaste),
        total_economic_loss_inr_lakhs: Number(totalLossLakhs.toFixed(2)),
        total_economic_loss_inr: Math.round(totalLossLakhs * 100_000),
        total_co2_tonnes: Math.round(totalCo2),
        record_count: activeRows.length,
        database_record_count: dbCount,
        best_model: engine.bestModelName,
        best_r2: engine.benchmarks[0].r2,
        best_rmse: engine.benchmarks[0].rmse,
      },
      benchmarks: engine.benchmarks,
      train_rows: engine.trainRows,
      test_rows: engine.testRows,
      charts: {
        regional_overview: buildRegionalOverviewChart(activeRows),
        category_loss: buildCategoryLossChart(activeRows),
      },
    });
  });

  app.get('/api/analytics', (_req, res) => {
    const rows = engine.records;
    const wastes = rows.map((r) => r.food_waste_tonnes);
    const temps = rows.map((r) => r.avg_temp_c);
    const rains = rows.map((r) => r.rainfall_mm);

    let holSum = 0;
    let holCnt = 0;
    let normSum = 0;
    let normCnt = 0;
    let upSum = 0;
    let downSum = 0;

    for (const r of rows) {
      if (r.festival_wedding_peak === 1) {
        holSum += r.food_waste_tonnes;
        holCnt++;
      } else {
        normSum += r.food_waste_tonnes;
        normCnt++;
      }
      if (r.waste_type === 'Upstream Food Loss') {
        upSum += r.food_waste_tonnes;
      } else {
        downSum += r.food_waste_tonnes;
      }
    }

    const holMean = holSum / Math.max(holCnt, 1);
    const normMean = normSum / Math.max(normCnt, 1);
    const totalSum = Math.max(upSum + downSum, 1);

    res.json({
      stats: {
        temp_corr: pearsonCorrelation(temps, wastes),
        precip_corr: pearsonCorrelation(rains, wastes),
        holiday_lift_pct: Number((((holMean / Math.max(normMean, 1)) - 1) * 100).toFixed(1)),
        upstream_share_pct: Number(((upSum / totalSum) * 100).toFixed(1)),
        downstream_share_pct: Number(((downSum / totalSum) * 100).toFixed(1)),
      },
      charts: {
        upstream_downstream: buildUpstreamDownstreamChart(rows),
        seasonal_climate: buildSeasonalClimateChart(rows),
        holiday_spike: buildHolidaySpikeChart(rows),
      },
    });
  });

  app.post('/api/upload', (req, res) => {
    try {
      const filenameRaw =
        typeof req.body === 'object' && req.body !== null
          ? String((req.body as { filename?: unknown }).filename ?? 'uploaded.csv')
          : 'uploaded.csv';
      const csvContent =
        typeof req.body === 'object' && req.body !== null
          ? String((req.body as { csv?: unknown }).csv ?? '')
          : String(req.body ?? '');

      const safeFilename = path.basename(filenameRaw).slice(0, 120);
      if (!safeFilename.toLowerCase().endsWith('.csv')) {
        res.status(400).json({ detail: 'Only .csv files are accepted.' });
        return;
      }
      if (!csvContent.trim() || Buffer.byteLength(csvContent, 'utf-8') > 5 * 1024 * 1024) {
        res.status(400).json({ detail: 'CSV payload must be non-empty and under 5 MB.' });
        return;
      }

      const summary = analyzeUploadedCsv(csvContent);
      const result = db
        .prepare(
          `INSERT INTO uploaded_datasets (
            filename, row_count, total_waste_tonnes, total_economic_loss_inr,
            total_co2_tonnes, top_region, top_category
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          safeFilename,
          summary.row_count,
          summary.total_waste_tonnes,
          summary.total_economic_loss_inr,
          summary.total_co2_tonnes,
          summary.top_region,
          summary.top_category
        );

      res.json({
        upload_id: Number(result.lastInsertRowid),
        filename: safeFilename,
        row_count: summary.row_count,
        total_waste_tonnes: summary.total_waste_tonnes,
        total_economic_loss_inr: summary.total_economic_loss_inr,
        total_co2_tonnes: summary.total_co2_tonnes,
        top_region: summary.top_region,
        top_category: summary.top_category,
        chart: buildUploadedSummaryChart(summary.by_category),
      });
    } catch (err) {
      res.status(400).json({
        detail: err instanceof Error ? err.message : 'Unable to parse CSV file.',
      });
    }
  });

  app.get('/api/sample-csv', (_req, res) => {
    const sampleRows = engine.records.slice(0, 15);
    const header =
      'record_id,state,region,food_category,supply_chain_stage,food_waste_tonnes,economic_loss_inr_lakhs,co2_equivalent_tonnes';
    const body = sampleRows.map((r) =>
      [
        r.record_id,
        r.state,
        r.region,
        r.food_category,
        r.supply_chain_stage,
        r.food_waste_tonnes,
        r.economic_loss_inr_lakhs,
        r.co2_equivalent_tonnes,
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="sample_indian_food_waste_20000.csv"'
    );
    res.send([header, ...body].join('\n'));
  });

  app.post('/api/predict', (req, res) => {
    try {
      const validated = validatePredictionInput(
        (req.body ?? {}) as Record<string, unknown>
      );
      const prediction = engine.predict(validated);
      const region = STATE_REGION_MAP[validated.state];

      const insert = db
        .prepare(
          `INSERT INTO prediction_logs (
            state, region, district_tier, food_category, supply_chain_stage,
            year, month, total_food_handled_tonnes, cold_storage_capacity_mt,
            cold_storage_deficit_pct, avg_transit_hours, avg_temp_c, rainfall_mm,
            festival_wedding_peak, predicted_waste_tonnes,
            predicted_economic_loss_inr_lakhs, predicted_economic_loss_inr,
            predicted_co2_tonnes, model_name
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          validated.state,
          region,
          validated.district_tier,
          validated.food_category,
          validated.supply_chain_stage,
          validated.year,
          validated.month,
          validated.total_food_handled_tonnes,
          validated.cold_storage_capacity_mt,
          validated.cold_storage_deficit_pct,
          validated.avg_transit_hours,
          validated.avg_temp_c,
          validated.rainfall_mm,
          validated.festival_wedding_peak,
          prediction.predicted_waste_tonnes,
          prediction.predicted_economic_loss_inr_lakhs,
          prediction.predicted_economic_loss_inr,
          prediction.predicted_co2_tonnes,
          prediction.model_name
        );

      res.json({
        record_id: Number(insert.lastInsertRowid),
        ...prediction,
        shap_chart: buildShapBarChart(prediction.shap_contributions),
      });
    } catch (err) {
      res.status(400).json({
        detail: err instanceof Error ? err.message : 'Invalid prediction input.',
      });
    }
  });

  app.post('/api/simulate', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const coldPct = Number(body.cold_storage_expansion_pct ?? 25);
    const redistPct = Number(body.surplus_redistribution_pct ?? 20);
    const stateFilter = String(body.state_filter ?? 'All');
    const regionFilter = String(body.region_filter ?? 'All');
    const categoryFilter = String(body.category_filter ?? 'All');
    const saveScenario = Boolean(body.save_scenario);
    const scenarioName = String(body.scenario_name ?? '').trim().slice(0, 100);

    if (!Number.isFinite(coldPct) || coldPct < 0 || coldPct > 100) {
      res.status(400).json({ detail: 'cold_storage_expansion_pct must be 0–100.' });
      return;
    }
    if (!Number.isFinite(redistPct) || redistPct < 0 || redistPct > 100) {
      res.status(400).json({ detail: 'surplus_redistribution_pct must be 0–100.' });
      return;
    }
    if (stateFilter !== 'All' && !ALLOWED_STATES.has(stateFilter)) {
      res.status(400).json({ detail: 'Invalid state_filter.' });
      return;
    }
    if (regionFilter !== 'All' && !ALLOWED_REGIONS.has(regionFilter)) {
      res.status(400).json({ detail: 'Invalid region_filter.' });
      return;
    }
    if (categoryFilter !== 'All' && !ALLOWED_CATEGORIES.has(categoryFilter)) {
      res.status(400).json({ detail: 'Invalid category_filter.' });
      return;
    }

    const sim = engine.simulate({
      cold_storage_expansion_pct: coldPct,
      surplus_redistribution_pct: redistPct,
      state_filter: stateFilter,
      region_filter: regionFilter,
      category_filter: categoryFilter,
    });

    const scopeLabel =
      stateFilter !== 'All'
        ? stateFilter
        : regionFilter !== 'All'
          ? `${regionFilter} Zone`
          : 'All India';

    let savedScenarioId: number | null = null;
    if (saveScenario) {
      const label =
        scenarioName ||
        `Cold +${coldPct}% / Redist +${redistPct}% (${scopeLabel})`;
      const insert = db
        .prepare(
          `INSERT INTO simulation_scenarios (
            scenario_name, cold_storage_expansion_pct, surplus_redistribution_pct,
            region_filter, category_filter, baseline_waste_tonnes,
            projected_waste_tonnes, food_saved_tonnes, economic_saved_inr,
            co2_saved_tonnes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          label,
          coldPct,
          redistPct,
          scopeLabel,
          categoryFilter,
          sim.baseline_waste_tonnes,
          sim.projected_waste_tonnes,
          sim.food_saved_tonnes,
          sim.economic_saved_inr,
          sim.co2_saved_tonnes
        );
      savedScenarioId = Number(insert.lastInsertRowid);
    }

    res.json({
      ...sim,
      comparison_chart: buildSimulationChart(sim.stage_breakdown),
      saved_scenario_id: savedScenarioId,
    });
  });

  app.get('/api/scenarios', (_req, res) => {
    const rows = db
      .prepare('SELECT * FROM simulation_scenarios ORDER BY id DESC LIMIT 20')
      .all();
    res.json({ scenarios: rows });
  });

  app.get('/api/history', (req, res) => {
    const stateFilter = String(req.query.state ?? 'All');
    const search = String(req.query.q ?? '').trim().toLowerCase();

    const rows =
      stateFilter !== 'All' && ALLOWED_STATES.has(stateFilter)
        ? db
            .prepare(
              'SELECT * FROM prediction_logs WHERE state = ? ORDER BY id DESC LIMIT 250'
            )
            .all(stateFilter)
        : db
            .prepare('SELECT * FROM prediction_logs ORDER BY id DESC LIMIT 250')
            .all();

    const filtered = search
      ? rows.filter((r) => {
          const rec = r as Record<string, unknown>;
          return (
            String(rec.state ?? '').toLowerCase().includes(search) ||
            String(rec.region ?? '').toLowerCase().includes(search) ||
            String(rec.food_category ?? '').toLowerCase().includes(search) ||
            String(rec.supply_chain_stage ?? '').toLowerCase().includes(search) ||
            String(rec.model_name ?? '').toLowerCase().includes(search)
          );
        })
      : rows;

    res.json({ records: filtered });
  });

  app.get('/api/export', (_req, res) => {
    const rows = db
      .prepare('SELECT * FROM prediction_logs ORDER BY id DESC')
      .all() as Array<Record<string, unknown>>;

    const columns = [
      'id',
      'created_at',
      'state',
      'region',
      'district_tier',
      'food_category',
      'supply_chain_stage',
      'year',
      'month',
      'total_food_handled_tonnes',
      'cold_storage_capacity_mt',
      'cold_storage_deficit_pct',
      'avg_transit_hours',
      'avg_temp_c',
      'rainfall_mm',
      'festival_wedding_peak',
      'predicted_waste_tonnes',
      'predicted_economic_loss_inr_lakhs',
      'predicted_economic_loss_inr',
      'predicted_co2_tonnes',
      'model_name',
    ];

    const lines = [
      columns.join(','),
      ...rows.map((r) => columns.map((col) => sanitizeCsvCell(r[col])).join(',')),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="india_food_waste_prediction_history.csv"'
    );
    res.send(lines.join('\n'));
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Food Waste Prediction & Analysis Platform (India 20,000-Row Edition) listening on http://localhost:${PORT} (SQLite: ${engine.records.length} rows, Best ML Model: ${engine.bestModelName})`
    );
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
