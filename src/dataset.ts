import fs from 'node:fs';
import path from 'node:path';
import {
  FOOD_CATEGORIES,
  FoodCategory,
  FoodWasteRecord,
  INDIAN_STATES,
  IndianState,
  monthToSeason,
  REGIONS,
  Region,
  Season,
  STATE_REGION_MAP,
  SUPPLY_CHAIN_STAGES,
  SupplyChainStage,
  UPSTREAM_STAGES,
  URBAN_TIERS,
  UrbanTier,
} from './ml/constants.ts';

export const DATASET_FILENAME = 'indian_state_food_waste_20000.csv';

export interface DatasetColumnSpec {
  name: string;
  type: 'string' | 'integer' | 'float' | 'binary';
  unit: string;
  description: string;
}

export const DATASET_SCHEMA: DatasetColumnSpec[] = [
  { name: 'record_id', type: 'string', unit: 'ID', description: 'Unique record identifier (IND-FW-00001 to IND-FW-20000)' },
  { name: 'date', type: 'string', unit: 'YYYY-MM-DD', description: 'Monthly observation date (2020-01-01 to 2026-12-01)' },
  { name: 'year', type: 'integer', unit: 'Year', description: 'Calendar year (2020–2026)' },
  { name: 'month', type: 'integer', unit: '1–12', description: 'Calendar month number' },
  { name: 'season', type: 'string', unit: 'Category', description: 'Indian meteorological season (Winter, Summer, Monsoon, Post-Monsoon)' },
  { name: 'state', type: 'string', unit: 'State', description: 'Indian state (28 states covered)' },
  { name: 'region', type: 'string', unit: 'Zone', description: 'Indian geographic zone (North, South, East, West, Central, Northeast)' },
  { name: 'district_tier', type: 'string', unit: 'Tier', description: 'Urbanization tier (Tier 1 Metro, Tier 2 Urban, Tier 3 / Rural)' },
  { name: 'population_lakhs', type: 'float', unit: 'Lakhs', description: 'District catchment population in lakhs' },
  { name: 'urbanization_pct', type: 'float', unit: '%', description: 'Urban population share percentage' },
  { name: 'per_capita_income_inr', type: 'float', unit: '₹ / yr', description: 'Annual per-capita income in Indian Rupees' },
  { name: 'food_category', type: 'string', unit: 'Category', description: 'Food commodity group (7 categories)' },
  { name: 'supply_chain_stage', type: 'string', unit: 'Stage', description: 'Supply-chain stage from Post-Harvest to Hospitality & Weddings' },
  { name: 'waste_type', type: 'string', unit: 'Class', description: 'Upstream Food Loss vs. Downstream Food Waste' },
  { name: 'cold_storage_capacity_mt', type: 'float', unit: 'MT', description: 'Installed cold-storage capacity in metric tonnes' },
  { name: 'cold_storage_deficit_pct', type: 'float', unit: '%', description: 'Estimated cold-chain infrastructure shortfall percentage' },
  { name: 'avg_transit_hours', type: 'float', unit: 'Hours', description: 'Average farmgate/mandi-to-market transit duration' },
  { name: 'avg_temp_c', type: 'float', unit: '°C', description: 'Monthly average ambient temperature' },
  { name: 'rainfall_mm', type: 'float', unit: 'mm', description: 'Monthly precipitation including monsoon rainfall' },
  { name: 'festival_wedding_peak', type: 'binary', unit: '0 / 1', description: 'Indicator for major Indian festival or wedding season peak' },
  { name: 'total_food_handled_tonnes', type: 'float', unit: 'Tonnes', description: 'Total monthly food volume handled in the district chain' },
  { name: 'waste_percentage', type: 'float', unit: '%', description: 'Share of handled food lost or wasted' },
  { name: 'food_waste_tonnes', type: 'float', unit: 'Tonnes', description: 'Target variable: total food wasted in metric tonnes' },
  { name: 'economic_loss_inr_lakhs', type: 'float', unit: '₹ Lakhs', description: 'Target variable: direct financial loss in INR Lakhs' },
  { name: 'co2_equivalent_tonnes', type: 'float', unit: 'tCO₂e', description: 'Target variable: lifecycle greenhouse gas emissions' },
];

export function resolveDatasetCsvPath(): string {
  const candidates = [
    path.resolve(process.cwd(), 'dataset', DATASET_FILENAME),
    path.resolve(process.cwd(), 'food-waste-web-platform', 'dataset', DATASET_FILENAME),
    path.resolve(
      process.cwd(),
      'public',
      'assets',
      'aistudio',
      'indian_state_food_waste_20000_21faface.csv'
    ),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    `Dataset CSV (${DATASET_FILENAME}) not found in dataset/ or public/assets/aistudio/.`
  );
}

function parseCsvRow(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

const VALID_STATES = new Set<string>(INDIAN_STATES);
const VALID_REGIONS = new Set<string>(REGIONS);
const VALID_TIERS = new Set<string>(URBAN_TIERS);
const VALID_CATEGORIES = new Set<string>(FOOD_CATEGORIES);
const VALID_STAGES = new Set<string>(SUPPLY_CHAIN_STAGES);

export function loadIndianDatasetFromCsv(csvPath?: string): FoodWasteRecord[] {
  const filePath = csvPath ?? resolveDatasetCsvPath();
  const raw = fs.readFileSync(filePath, 'utf-8').replace(/^\uFEFF/, '');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    throw new Error(`Dataset CSV at ${filePath} contains no data rows.`);
  }

  const header = parseCsvRow(lines[0]).map((h) => h.trim().toLowerCase());
  const idx = new Map<string, number>();
  header.forEach((col, i) => idx.set(col, i));

  const getStr = (parts: string[], col: string): string => {
    const i = idx.get(col);
    return i !== undefined ? (parts[i] ?? '') : '';
  };
  const getNum = (parts: string[], col: string): number => {
    const rawVal = getStr(parts, col);
    const n = Number(rawVal);
    return Number.isFinite(n) ? n : 0;
  };

  const records: FoodWasteRecord[] = [];
  for (let lineIdx = 1; lineIdx < lines.length; lineIdx++) {
    const parts = parseCsvRow(lines[lineIdx]);
    if (parts.length < 20) continue;

    const stateRaw = getStr(parts, 'state');
    const state = (VALID_STATES.has(stateRaw) ? stateRaw : 'Maharashtra') as IndianState;
    const regionRaw = getStr(parts, 'region');
    const region = (
      VALID_REGIONS.has(regionRaw) ? regionRaw : STATE_REGION_MAP[state]
    ) as Region;
    const tierRaw = getStr(parts, 'district_tier');
    const district_tier = (
      VALID_TIERS.has(tierRaw) ? tierRaw : 'Tier 2 Urban'
    ) as UrbanTier;
    const catRaw = getStr(parts, 'food_category');
    const food_category = (
      VALID_CATEGORIES.has(catRaw) ? catRaw : 'Vegetables'
    ) as FoodCategory;
    const stageRaw = getStr(parts, 'supply_chain_stage');
    const supply_chain_stage = (
      VALID_STAGES.has(stageRaw) ? stageRaw : 'Post-Harvest'
    ) as SupplyChainStage;

    const year = Math.round(getNum(parts, 'year'));
    const month = Math.round(getNum(parts, 'month'));
    const seasonRaw = getStr(parts, 'season') as Season;
    const season: Season =
      seasonRaw === 'Winter' ||
      seasonRaw === 'Summer' ||
      seasonRaw === 'Monsoon' ||
      seasonRaw === 'Post-Monsoon'
        ? seasonRaw
        : monthToSeason(month);

    const wasteTypeRaw = getStr(parts, 'waste_type');
    const waste_type: 'Upstream Food Loss' | 'Downstream Food Waste' =
      wasteTypeRaw === 'Upstream Food Loss' || UPSTREAM_STAGES.has(supply_chain_stage)
        ? 'Upstream Food Loss'
        : 'Downstream Food Waste';

    const lossLakhs = getNum(parts, 'economic_loss_inr_lakhs');

    records.push({
      record_id: getStr(parts, 'record_id') || `IND-FW-${String(lineIdx).padStart(5, '0')}`,
      date: getStr(parts, 'date') || `${year}-${String(month).padStart(2, '0')}-01`,
      year,
      month,
      season,
      state,
      region,
      district_tier,
      population_lakhs: getNum(parts, 'population_lakhs'),
      urbanization_pct: getNum(parts, 'urbanization_pct'),
      per_capita_income_inr: getNum(parts, 'per_capita_income_inr'),
      food_category,
      supply_chain_stage,
      waste_type,
      cold_storage_capacity_mt: getNum(parts, 'cold_storage_capacity_mt'),
      cold_storage_deficit_pct: getNum(parts, 'cold_storage_deficit_pct'),
      avg_transit_hours: getNum(parts, 'avg_transit_hours'),
      avg_temp_c: getNum(parts, 'avg_temp_c'),
      rainfall_mm: getNum(parts, 'rainfall_mm'),
      festival_wedding_peak: Math.round(getNum(parts, 'festival_wedding_peak')),
      total_food_handled_tonnes: getNum(parts, 'total_food_handled_tonnes'),
      waste_percentage: getNum(parts, 'waste_percentage'),
      food_waste_tonnes: getNum(parts, 'food_waste_tonnes'),
      economic_loss_inr_lakhs: lossLakhs,
      economic_loss_inr: Math.round(lossLakhs * 100_000),
      co2_equivalent_tonnes: getNum(parts, 'co2_equivalent_tonnes'),
    });
  }

  return records;
}

export interface StateDemographicBaseline {
  population_lakhs: number;
  urbanization_pct: number;
  per_capita_income_inr: number;
  avg_waste_tonnes: number;
}

export function buildStateBaselines(
  records: FoodWasteRecord[]
): Record<string, StateDemographicBaseline> {
  const agg = new Map<
    string,
    { pop: number; urb: number; inc: number; waste: number; count: number }
  >();
  for (const r of records) {
    const cur = agg.get(r.state) ?? { pop: 0, urb: 0, inc: 0, waste: 0, count: 0 };
    cur.pop += r.population_lakhs;
    cur.urb += r.urbanization_pct;
    cur.inc += r.per_capita_income_inr;
    cur.waste += r.food_waste_tonnes;
    cur.count += 1;
    agg.set(r.state, cur);
  }
  const out: Record<string, StateDemographicBaseline> = {};
  for (const [state, v] of agg.entries()) {
    out[state] = {
      population_lakhs: Number((v.pop / v.count).toFixed(2)),
      urbanization_pct: Number((v.urb / v.count).toFixed(1)),
      per_capita_income_inr: Math.round(v.inc / v.count),
      avg_waste_tonnes: Number((v.waste / v.count).toFixed(2)),
    };
  }
  return out;
}

export interface DatasetSummary {
  filename: string;
  total_records: number;
  column_count: number;
  state_count: number;
  region_count: number;
  category_count: number;
  stage_count: number;
  year_range: string;
  total_waste_tonnes: number;
  total_economic_loss_inr_lakhs: number;
  total_economic_loss_inr: number;
  total_co2_tonnes: number;
  avg_waste_percentage: number;
  avg_cold_storage_deficit_pct: number;
}

export function computeDatasetSummary(records: FoodWasteRecord[]): DatasetSummary {
  let totalWaste = 0;
  let totalLossLakhs = 0;
  let totalCo2 = 0;
  let sumWastePct = 0;
  let sumDeficitPct = 0;
  let minYear = Infinity;
  let maxYear = -Infinity;
  const states = new Set<string>();
  const regions = new Set<string>();
  const categories = new Set<string>();
  const stages = new Set<string>();

  for (const r of records) {
    totalWaste += r.food_waste_tonnes;
    totalLossLakhs += r.economic_loss_inr_lakhs;
    totalCo2 += r.co2_equivalent_tonnes;
    sumWastePct += r.waste_percentage;
    sumDeficitPct += r.cold_storage_deficit_pct;
    if (r.year < minYear) minYear = r.year;
    if (r.year > maxYear) maxYear = r.year;
    states.add(r.state);
    regions.add(r.region);
    categories.add(r.food_category);
    stages.add(r.supply_chain_stage);
  }

  const n = Math.max(records.length, 1);
  return {
    filename: DATASET_FILENAME,
    total_records: records.length,
    column_count: DATASET_SCHEMA.length,
    state_count: states.size,
    region_count: regions.size,
    category_count: categories.size,
    stage_count: stages.size,
    year_range: `${minYear}–${maxYear}`,
    total_waste_tonnes: Number(totalWaste.toFixed(2)),
    total_economic_loss_inr_lakhs: Number(totalLossLakhs.toFixed(2)),
    total_economic_loss_inr: Math.round(totalLossLakhs * 100_000),
    total_co2_tonnes: Number(totalCo2.toFixed(2)),
    avg_waste_percentage: Number((sumWastePct / n).toFixed(2)),
    avg_cold_storage_deficit_pct: Number((sumDeficitPct / n).toFixed(2)),
  };
}
