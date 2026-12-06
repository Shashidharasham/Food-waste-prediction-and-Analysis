import {
  CATEGORY_FACTORS,
  EngineeredRecord,
  FOOD_CATEGORIES,
  FoodWasteRecord,
  ModelBenchmark,
  monthToSeason,
  PredictionInput,
  PredictionResult,
  REGIONS,
  SEASONS,
  ShapContribution,
  SimulationInput,
  SimulationResult,
  StageSimulationBreakdown,
  STATE_REGION_MAP,
  SUPPLY_CHAIN_STAGES,
  UPSTREAM_STAGES,
  URBAN_TIERS,
} from './constants.ts';
import {
  buildStateBaselines,
  loadIndianDatasetFromCsv,
  StateDemographicBaseline,
} from '../dataset.ts';

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundTo(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function loadDatasetRecords(csvPath?: string): FoodWasteRecord[] {
  return loadIndianDatasetFromCsv(csvPath);
}

export function engineerFeatures(rows: FoodWasteRecord[]): EngineeredRecord[] {
  const sorted = [...rows].sort((a, b) => {
    return (
      a.state.localeCompare(b.state) ||
      a.district_tier.localeCompare(b.district_tier) ||
      a.food_category.localeCompare(b.food_category) ||
      a.supply_chain_stage.localeCompare(b.supply_chain_stage) ||
      a.year - b.year ||
      a.month - b.month
    );
  });

  const groupValues = new Map<string, number[]>();
  for (const row of sorted) {
    const key = `${row.state}|${row.district_tier}|${row.food_category}|${row.supply_chain_stage}`;
    const arr = groupValues.get(key) ?? [];
    arr.push(row.food_waste_tonnes);
    groupValues.set(key, arr);
  }

  const groupMedians = new Map<string, number>();
  for (const [key, vals] of groupValues.entries()) {
    const s = [...vals].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    groupMedians.set(key, s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid]);
  }

  const prevByKey = new Map<string, number>();
  return sorted.map((row) => {
    const key = `${row.state}|${row.district_tier}|${row.food_category}|${row.supply_chain_stage}`;
    const prev = prevByKey.has(key)
      ? prevByKey.get(key)!
      : (groupMedians.get(key) ?? row.food_waste_tonnes);
    prevByKey.set(key, row.food_waste_tonnes);

    const rad = (2 * Math.PI * row.month) / 12;
    return {
      ...row,
      month_sin: roundTo(Math.sin(rad), 6),
      month_cos: roundTo(Math.cos(rad), 6),
      prev_month_waste: roundTo(prev, 2),
    };
  });
}

export function chronologicalSplit(rows: FoodWasteRecord[]): {
  train: EngineeredRecord[];
  test: EngineeredRecord[];
} {
  const engineered = engineerFeatures(rows);
  return {
    train: engineered.filter((r) => r.year <= 2024),
    test: engineered.filter((r) => r.year >= 2025),
  };
}

const NUMERIC_FEATURE_NAMES = [
  'Year',
  'Seasonal Cycle (sin)',
  'Seasonal Cycle (cos)',
  'Food Handled (Tonnes)',
  'Cold Storage Capacity (MT)',
  'Cold-Storage Deficit (%)',
  'Avg Transit Hours',
  'Average Temperature (°C)',
  'Monsoon Rainfall (mm)',
  'Festival / Wedding Peak',
  'Population (Lakhs)',
  'Urbanization (%)',
  'Per-Capita Income (₹)',
  'Previous Month Waste (t)',
] as const;

export const FEATURE_NAMES: string[] = [
  ...REGIONS.map((r) => `Zone: ${r}`),
  ...URBAN_TIERS.map((u) => `Tier: ${u}`),
  ...FOOD_CATEGORIES.map((c) => `Category: ${c}`),
  ...SUPPLY_CHAIN_STAGES.map((s) => `Stage: ${s}`),
  ...SEASONS.map((s) => `Season: ${s}`),
  ...NUMERIC_FEATURE_NAMES,
];

const CAT_COUNT =
  REGIONS.length +
  URBAN_TIERS.length +
  FOOD_CATEGORIES.length +
  SUPPLY_CHAIN_STAGES.length +
  SEASONS.length;

interface ScalerParams {
  means: number[];
  stds: number[];
}

function rawVectorFromRecord(row: EngineeredRecord): number[] {
  const vec = new Array<number>(FEATURE_NAMES.length).fill(0);
  let offset = 0;

  const rIdx = REGIONS.indexOf(row.region);
  if (rIdx >= 0) vec[offset + rIdx] = 1;
  offset += REGIONS.length;

  const uIdx = URBAN_TIERS.indexOf(row.district_tier);
  if (uIdx >= 0) vec[offset + uIdx] = 1;
  offset += URBAN_TIERS.length;

  const cIdx = FOOD_CATEGORIES.indexOf(row.food_category);
  if (cIdx >= 0) vec[offset + cIdx] = 1;
  offset += FOOD_CATEGORIES.length;

  const sIdx = SUPPLY_CHAIN_STAGES.indexOf(row.supply_chain_stage);
  if (sIdx >= 0) vec[offset + sIdx] = 1;
  offset += SUPPLY_CHAIN_STAGES.length;

  const seIdx = SEASONS.indexOf(row.season);
  if (seIdx >= 0) vec[offset + seIdx] = 1;
  offset += SEASONS.length;

  vec[offset + 0] = row.year;
  vec[offset + 1] = row.month_sin;
  vec[offset + 2] = row.month_cos;
  vec[offset + 3] = row.total_food_handled_tonnes;
  vec[offset + 4] = row.cold_storage_capacity_mt;
  vec[offset + 5] = row.cold_storage_deficit_pct;
  vec[offset + 6] = row.avg_transit_hours;
  vec[offset + 7] = row.avg_temp_c;
  vec[offset + 8] = row.rainfall_mm;
  vec[offset + 9] = row.festival_wedding_peak;
  vec[offset + 10] = row.population_lakhs;
  vec[offset + 11] = row.urbanization_pct;
  vec[offset + 12] = row.per_capita_income_inr;
  vec[offset + 13] = row.prev_month_waste;
  return vec;
}

function fitScaler(rawMatrix: number[][]): ScalerParams {
  const numCount = NUMERIC_FEATURE_NAMES.length;
  const means = new Array<number>(numCount).fill(0);
  const stds = new Array<number>(numCount).fill(1);
  const n = rawMatrix.length;

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < numCount; j++) {
      means[j] += rawMatrix[i][CAT_COUNT + j];
    }
  }
  for (let j = 0; j < numCount; j++) {
    means[j] /= Math.max(n, 1);
  }

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < numCount; j++) {
      const diff = rawMatrix[i][CAT_COUNT + j] - means[j];
      stds[j] += diff * diff;
    }
  }
  for (let j = 0; j < numCount; j++) {
    stds[j] = Math.sqrt(stds[j] / Math.max(n, 1)) || 1;
  }

  return { means, stds };
}

function applyScaler(rawVec: number[], scaler: ScalerParams): Float64Array {
  const scaled = new Float64Array(rawVec.length);
  for (let i = 0; i < CAT_COUNT; i++) {
    scaled[i] = rawVec[i];
  }
  for (let j = 0; j < NUMERIC_FEATURE_NAMES.length; j++) {
    scaled[CAT_COUNT + j] = (rawVec[CAT_COUNT + j] - scaler.means[j]) / scaler.stds[j];
  }
  return scaled;
}

function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = A.length;
  const M = A.map((row, idx) => [...row, b[idx]]);
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const absVal = Math.abs(M[r][col]);
      if (absVal > maxAbs) {
        maxAbs = absVal;
        pivotRow = r;
      }
    }
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const pivot = Math.abs(M[col][col]) < 1e-10 ? 1e-10 : M[col][col];
    for (let c = col; c <= n; c++) {
      M[col][c] /= pivot;
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      if (factor === 0) continue;
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }
  return M.map((row) => row[n]);
}

interface RidgeModel {
  intercept: number;
  weights: number[];
}

function fitRidgeRegression(
  X: Float64Array[],
  y: Float64Array,
  lambda = 1.5
): RidgeModel {
  const n = X.length;
  const d = X[0].length;
  const p = d + 1;
  const xtx = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const xty = new Array<number>(p).fill(0);

  for (let i = 0; i < n; i++) {
    const row = X[i];
    const target = y[i];
    xtx[0][0] += 1;
    xty[0] += target;
    for (let j = 0; j < d; j++) {
      const xj = row[j];
      if (xj === 0) continue;
      xtx[0][j + 1] += xj;
      xtx[j + 1][0] += xj;
      xty[j + 1] += xj * target;
      for (let k = j; k < d; k++) {
        const xk = row[k];
        if (xk === 0) continue;
        const prod = xj * xk;
        xtx[j + 1][k + 1] += prod;
        if (k !== j) xtx[k + 1][j + 1] += prod;
      }
    }
  }
  for (let j = 1; j < p; j++) {
    xtx[j][j] += lambda;
  }

  const sol = solveLinearSystem(xtx, xty);
  return { intercept: sol[0], weights: sol.slice(1) };
}

function predictRidge(model: RidgeModel, x: Float64Array): number {
  let pred = model.intercept;
  for (let j = 0; j < model.weights.length; j++) {
    pred += model.weights[j] * x[j];
  }
  return Math.max(0, pred);
}

interface TreeNode {
  isLeaf: boolean;
  value: number;
  featureIndex: number;
  threshold: number;
  left?: TreeNode;
  right?: TreeNode;
}

interface TreeOptions {
  maxDepth: number;
  minSamplesLeaf: number;
  featureSubsampleRatio: number;
  bins: number;
  regLambda: number;
}

function buildRegressionTree(
  X: Float64Array[],
  y: Float64Array,
  indices: number[],
  rng: () => number,
  opts: TreeOptions,
  depth = 0
): TreeNode {
  const n = indices.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += y[indices[i]];
  const mean = sum / Math.max(n, 1);
  const leafValue = sum / (n + opts.regLambda);

  if (depth >= opts.maxDepth || n < opts.minSamplesLeaf * 2) {
    return { isLeaf: true, value: leafValue, featureIndex: -1, threshold: 0 };
  }

  const numFeatures = X[0].length;
  const candidateFeatures: number[] = [];
  for (let f = 0; f < numFeatures; f++) {
    if (opts.featureSubsampleRatio >= 0.999 || rng() <= opts.featureSubsampleRatio) {
      candidateFeatures.push(f);
    }
  }
  if (candidateFeatures.length === 0) {
    candidateFeatures.push(Math.floor(rng() * numFeatures));
  }

  const parentScore = (sum * sum) / (n + opts.regLambda);
  let bestGain = 1e-6;
  let bestFeature = -1;
  let bestThreshold = 0;

  for (const f of candidateFeatures) {
    let minVal = Infinity;
    let maxVal = -Infinity;
    for (let i = 0; i < n; i++) {
      const v = X[indices[i]][f];
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }
    if (maxVal - minVal < 1e-8) continue;

    if (f < CAT_COUNT) {
      let leftSum = 0;
      let leftCnt = 0;
      for (let i = 0; i < n; i++) {
        const idx = indices[i];
        if (X[idx][f] <= 0.5) {
          leftSum += y[idx];
          leftCnt++;
        }
      }
      const rightCnt = n - leftCnt;
      if (leftCnt < opts.minSamplesLeaf || rightCnt < opts.minSamplesLeaf) continue;
      const rightSum = sum - leftSum;
      const gain =
        (leftSum * leftSum) / (leftCnt + opts.regLambda) +
        (rightSum * rightSum) / (rightCnt + opts.regLambda) -
        parentScore;
      if (gain > bestGain) {
        bestGain = gain;
        bestFeature = f;
        bestThreshold = 0.5;
      }
      continue;
    }

    const B = opts.bins;
    const binSums = new Float64Array(B);
    const binCounts = new Int32Array(B);
    const invSpan = B / (maxVal - minVal + 1e-9);
    for (let i = 0; i < n; i++) {
      const idx = indices[i];
      let b = Math.floor((X[idx][f] - minVal) * invSpan);
      if (b < 0) b = 0;
      if (b >= B) b = B - 1;
      binSums[b] += y[idx];
      binCounts[b] += 1;
    }

    let leftSum = 0;
    let leftCnt = 0;
    for (let b = 0; b < B - 1; b++) {
      leftSum += binSums[b];
      leftCnt += binCounts[b];
      const rightCnt = n - leftCnt;
      if (leftCnt < opts.minSamplesLeaf || rightCnt < opts.minSamplesLeaf) continue;
      const rightSum = sum - leftSum;
      const gain =
        (leftSum * leftSum) / (leftCnt + opts.regLambda) +
        (rightSum * rightSum) / (rightCnt + opts.regLambda) -
        parentScore;
      if (gain > bestGain) {
        bestGain = gain;
        bestFeature = f;
        bestThreshold = minVal + ((b + 1) * (maxVal - minVal)) / B;
      }
    }
  }

  if (bestFeature === -1) {
    return { isLeaf: true, value: leafValue, featureIndex: -1, threshold: 0 };
  }

  const leftIdx: number[] = [];
  const rightIdx: number[] = [];
  for (let i = 0; i < n; i++) {
    const idx = indices[i];
    if (X[idx][bestFeature] <= bestThreshold) {
      leftIdx.push(idx);
    } else {
      rightIdx.push(idx);
    }
  }

  if (leftIdx.length === 0 || rightIdx.length === 0) {
    return { isLeaf: true, value: mean, featureIndex: -1, threshold: 0 };
  }

  return {
    isLeaf: false,
    value: mean,
    featureIndex: bestFeature,
    threshold: bestThreshold,
    left: buildRegressionTree(X, y, leftIdx, rng, opts, depth + 1),
    right: buildRegressionTree(X, y, rightIdx, rng, opts, depth + 1),
  };
}

function predictTree(node: TreeNode, x: Float64Array): number {
  let cur = node;
  while (!cur.isLeaf) {
    cur = x[cur.featureIndex] <= cur.threshold ? cur.left! : cur.right!;
  }
  return cur.value;
}

function accumulateTreeShap(
  node: TreeNode,
  x: Float64Array,
  scale: number,
  contributions: Float64Array
): void {
  let cur = node;
  while (!cur.isLeaf) {
    const next = x[cur.featureIndex] <= cur.threshold ? cur.left! : cur.right!;
    contributions[cur.featureIndex] += (next.value - cur.value) * scale;
    cur = next;
  }
}

interface TreeEnsembleModel {
  kind: 'forest' | 'boosted';
  baseValue: number;
  learningRate: number;
  trees: TreeNode[];
}

function fitRandomForest(
  X: Float64Array[],
  y: Float64Array,
  nTrees = 18,
  seed = 101
): TreeEnsembleModel {
  const rng = createRng(seed);
  const n = X.length;
  const trees: TreeNode[] = [];

  for (let t = 0; t < nTrees; t++) {
    const sample = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      sample[i] = Math.floor(rng() * n);
    }
    trees.push(
      buildRegressionTree(X, y, sample, rng, {
        maxDepth: 9,
        minSamplesLeaf: 12,
        featureSubsampleRatio: 0.65,
        bins: 20,
        regLambda: 0.0,
      })
    );
  }

  let avgBase = 0;
  for (const tree of trees) avgBase += tree.value;
  avgBase /= trees.length;

  return { kind: 'forest', baseValue: avgBase, learningRate: 1, trees };
}

function fitGradientBoostedTrees(
  X: Float64Array[],
  y: Float64Array,
  config: {
    nEstimators: number;
    learningRate: number;
    maxDepth: number;
    minSamplesLeaf: number;
    subsample: number;
    colsample: number;
    bins: number;
    regLambda: number;
    seed: number;
  }
): TreeEnsembleModel {
  const rng = createRng(config.seed);
  const n = X.length;
  let baseValue = 0;
  for (let i = 0; i < n; i++) baseValue += y[i];
  baseValue /= Math.max(n, 1);

  const preds = new Float64Array(n).fill(baseValue);
  const residuals = new Float64Array(n);
  const trees: TreeNode[] = [];

  for (let step = 0; step < config.nEstimators; step++) {
    for (let i = 0; i < n; i++) {
      residuals[i] = y[i] - preds[i];
    }

    const subIndices: number[] = [];
    for (let i = 0; i < n; i++) {
      if (rng() <= config.subsample) {
        subIndices.push(i);
      }
    }
    if (subIndices.length < 40) {
      for (let i = 0; i < n; i++) subIndices.push(i);
    }

    const tree = buildRegressionTree(X, residuals, subIndices, rng, {
      maxDepth: config.maxDepth,
      minSamplesLeaf: config.minSamplesLeaf,
      featureSubsampleRatio: config.colsample,
      bins: config.bins,
      regLambda: config.regLambda,
    });
    trees.push(tree);

    for (let i = 0; i < n; i++) {
      preds[i] += config.learningRate * predictTree(tree, X[i]);
    }
  }

  return {
    kind: 'boosted',
    baseValue,
    learningRate: config.learningRate,
    trees,
  };
}

function predictEnsemble(model: TreeEnsembleModel, x: Float64Array): number {
  if (model.kind === 'forest') {
    let sum = 0;
    for (const tree of model.trees) sum += predictTree(tree, x);
    return Math.max(0, sum / model.trees.length);
  }
  let pred = model.baseValue;
  for (const tree of model.trees) {
    pred += model.learningRate * predictTree(tree, x);
  }
  return Math.max(0, pred);
}

function explainEnsemble(
  model: TreeEnsembleModel,
  x: Float64Array,
  rawVec: number[]
): { baseValue: number; contributions: ShapContribution[] } {
  const shap = new Float64Array(FEATURE_NAMES.length);
  const scale =
    model.kind === 'forest' ? 1 / model.trees.length : model.learningRate;

  for (const tree of model.trees) {
    accumulateTreeShap(tree, x, scale, shap);
  }

  const ranked: ShapContribution[] = FEATURE_NAMES.map((feature, idx) => ({
    feature,
    shap_value: roundTo(shap[idx], 2),
    feature_value: roundTo(rawVec[idx], 3),
  }))
    .filter((item) => Math.abs(item.shap_value) > 0.01)
    .sort((a, b) => Math.abs(b.shap_value) - Math.abs(a.shap_value))
    .slice(0, 8);

  return {
    baseValue: roundTo(model.baseValue, 2),
    contributions: ranked,
  };
}

function evaluateMetrics(yTrue: Float64Array, yPred: number[]): {
  rmse: number;
  mae: number;
  r2: number;
} {
  const n = yTrue.length;
  let sumSqErr = 0;
  let sumAbsErr = 0;
  let meanY = 0;
  for (let i = 0; i < n; i++) meanY += yTrue[i];
  meanY /= Math.max(n, 1);

  let ssTot = 0;
  for (let i = 0; i < n; i++) {
    const err = yTrue[i] - yPred[i];
    sumSqErr += err * err;
    sumAbsErr += Math.abs(err);
    const diff = yTrue[i] - meanY;
    ssTot += diff * diff;
  }

  return {
    rmse: roundTo(Math.sqrt(sumSqErr / Math.max(n, 1)), 2),
    mae: roundTo(sumAbsErr / Math.max(n, 1), 2),
    r2: roundTo(1 - sumSqErr / Math.max(ssTot, 1e-9), 4),
  };
}

export interface TrainedFoodWasteEngine {
  records: FoodWasteRecord[];
  stateBaselines: Record<string, StateDemographicBaseline>;
  trainRows: number;
  testRows: number;
  bestModelName: string;
  benchmarks: ModelBenchmark[];
  predict: (input: PredictionInput) => PredictionResult;
  simulate: (input: SimulationInput) => SimulationResult;
}

export function trainFoodWasteEngine(
  providedRecords?: FoodWasteRecord[]
): TrainedFoodWasteEngine {
  const records = providedRecords ?? loadDatasetRecords();
  const stateBaselines = buildStateBaselines(records);
  const { train, test } = chronologicalSplit(records);

  const rawTrain = train.map(rawVectorFromRecord);
  const rawTest = test.map(rawVectorFromRecord);
  const scaler = fitScaler(rawTrain);

  const xTrain = rawTrain.map((v) => applyScaler(v, scaler));
  const xTest = rawTest.map((v) => applyScaler(v, scaler));
  const yTrain = Float64Array.from(train.map((r) => r.food_waste_tonnes));
  const yTest = Float64Array.from(test.map((r) => r.food_waste_tonnes));

  const ridge = fitRidgeRegression(xTrain, yTrain, 1.5);
  const rf = fitRandomForest(xTrain, yTrain, 16, 101);
  const xgb = fitGradientBoostedTrees(xTrain, yTrain, {
    nEstimators: 32,
    learningRate: 0.14,
    maxDepth: 6,
    minSamplesLeaf: 12,
    subsample: 0.82,
    colsample: 0.85,
    bins: 24,
    regLambda: 2.0,
    seed: 202,
  });
  const lgbm = fitGradientBoostedTrees(xTrain, yTrain, {
    nEstimators: 42,
    learningRate: 0.13,
    maxDepth: 7,
    minSamplesLeaf: 10,
    subsample: 0.86,
    colsample: 0.88,
    bins: 32,
    regLambda: 1.5,
    seed: 303,
  });

  const benchmarks: ModelBenchmark[] = [
    {
      model_name: 'Linear Regression',
      ...evaluateMetrics(yTest, xTest.map((x) => predictRidge(ridge, x))),
    },
    {
      model_name: 'Random Forest',
      ...evaluateMetrics(yTest, xTest.map((x) => predictEnsemble(rf, x))),
    },
    {
      model_name: 'XGBoost',
      ...evaluateMetrics(yTest, xTest.map((x) => predictEnsemble(xgb, x))),
    },
    {
      model_name: 'LightGBM',
      ...evaluateMetrics(yTest, xTest.map((x) => predictEnsemble(lgbm, x))),
    },
  ].sort((a, b) => a.rmse - b.rmse);

  const bestModelName = benchmarks[0].model_name;

  const modelLookup: Record<string, TreeEnsembleModel> = {
    'Random Forest': rf,
    XGBoost: xgb,
    LightGBM: lgbm,
  };
  const explainerModel = modelLookup[bestModelName] ?? lgbm;

  function predict(input: PredictionInput): PredictionResult {
    const region = input.region ?? STATE_REGION_MAP[input.state] ?? 'West';
    const season = monthToSeason(input.month);
    const baseline = stateBaselines[input.state] ?? {
      population_lakhs: 48.0,
      urbanization_pct: 37.0,
      per_capita_income_inr: 216_000,
      avg_waste_tonnes: 90.0,
    };

    const rad = (2 * Math.PI * input.month) / 12;
    const prevWaste =
      input.prev_month_waste !== undefined && Number.isFinite(input.prev_month_waste)
        ? input.prev_month_waste
        : roundTo(input.total_food_handled_tonnes * 0.125, 2);

    const syntheticRow: EngineeredRecord = {
      record_id: 'LIVE-PRED',
      date: `${input.year}-${String(input.month).padStart(2, '0')}-01`,
      year: input.year,
      month: input.month,
      season,
      state: input.state,
      region,
      district_tier: input.district_tier,
      population_lakhs: baseline.population_lakhs,
      urbanization_pct: baseline.urbanization_pct,
      per_capita_income_inr: baseline.per_capita_income_inr,
      food_category: input.food_category,
      supply_chain_stage: input.supply_chain_stage,
      waste_type: UPSTREAM_STAGES.has(input.supply_chain_stage)
        ? 'Upstream Food Loss'
        : 'Downstream Food Waste',
      cold_storage_capacity_mt: input.cold_storage_capacity_mt,
      cold_storage_deficit_pct: input.cold_storage_deficit_pct,
      avg_transit_hours: input.avg_transit_hours,
      avg_temp_c: input.avg_temp_c,
      rainfall_mm: input.rainfall_mm,
      festival_wedding_peak: input.festival_wedding_peak,
      total_food_handled_tonnes: input.total_food_handled_tonnes,
      waste_percentage: 0,
      food_waste_tonnes: 0,
      economic_loss_inr_lakhs: 0,
      economic_loss_inr: 0,
      co2_equivalent_tonnes: 0,
      month_sin: roundTo(Math.sin(rad), 6),
      month_cos: roundTo(Math.cos(rad), 6),
      prev_month_waste: prevWaste,
    };

    const rawVec = rawVectorFromRecord(syntheticRow);
    const scaledVec = applyScaler(rawVec, scaler);

    const predictedWaste =
      bestModelName === 'Linear Regression'
        ? predictRidge(ridge, scaledVec)
        : predictEnsemble(modelLookup[bestModelName], scaledVec);

    const catFactor = CATEGORY_FACTORS[input.food_category];
    const predictedLossLakhs = roundTo(predictedWaste * catFactor.inrLakhsPerTonne, 2);
    const predictedLossInr = Math.round(predictedLossLakhs * 100_000);
    const predictedCo2 = roundTo(predictedWaste * catFactor.co2PerTonne, 2);
    const shap = explainEnsemble(explainerModel, scaledVec, rawVec);

    return {
      predicted_waste_tonnes: roundTo(predictedWaste, 2),
      predicted_economic_loss_inr_lakhs: predictedLossLakhs,
      predicted_economic_loss_inr: predictedLossInr,
      predicted_co2_tonnes: predictedCo2,
      cold_storage_deficit_pct: roundTo(input.cold_storage_deficit_pct, 1),
      model_name: bestModelName,
      expected_base_value: shap.baseValue,
      shap_contributions: shap.contributions,
    };
  }

  function simulate(input: SimulationInput): SimulationResult {
    return runPolicySimulation(records, input);
  }

  return {
    records,
    stateBaselines,
    trainRows: train.length,
    testRows: test.length,
    bestModelName,
    benchmarks,
    predict,
    simulate,
  };
}

export function runPolicySimulation(
  records: FoodWasteRecord[],
  input: SimulationInput
): SimulationResult {
  const latestYear = records.reduce((acc, r) => Math.max(acc, r.year), 2026);
  const filtered = records.filter((r) => {
    if (r.year !== latestYear) return false;
    if (
      input.state_filter &&
      input.state_filter !== 'All' &&
      r.state !== input.state_filter
    ) {
      return false;
    }
    if (
      input.region_filter &&
      input.region_filter !== 'All' &&
      r.region !== input.region_filter
    ) {
      return false;
    }
    if (
      input.category_filter &&
      input.category_filter !== 'All' &&
      r.food_category !== input.category_filter
    ) {
      return false;
    }
    return true;
  });

  const coldFrac = Math.min(Math.max(input.cold_storage_expansion_pct / 100, 0), 1);
  const redistFrac = Math.min(Math.max(input.surplus_redistribution_pct / 100, 0), 1);

  const stageMap = new Map<
    string,
    {
      baseline: number;
      projected: number;
      saved: number;
      savedLakhs: number;
      savedCo2: number;
    }
  >();

  let totalBase = 0;
  let totalProj = 0;
  let totalSavedLakhs = 0;
  let totalSavedCo2 = 0;

  for (const row of filtered) {
    const perish = CATEGORY_FACTORS[row.food_category]?.perishability ?? 1.0;
    const deficitFactor = Math.min(Math.max(row.cold_storage_deficit_pct / 100, 0.1), 1.0);
    let coldReduction = 0;
    let redistReduction = 0;

    if (row.supply_chain_stage === 'Cold Storage & Transit') {
      coldReduction = Math.min(0.42 * coldFrac * Math.min(perish, 1.35) * (0.65 + 0.55 * deficitFactor), 0.55);
      redistReduction = 0.08 * redistFrac;
    } else if (row.supply_chain_stage === 'Post-Harvest') {
      coldReduction = Math.min(0.32 * coldFrac * Math.min(perish, 1.3) * (0.65 + 0.5 * deficitFactor), 0.45);
      redistReduction = 0.12 * redistFrac;
    } else if (row.supply_chain_stage === 'Retail & Mandi') {
      coldReduction = 0.14 * coldFrac * Math.min(perish, 1.2);
      redistReduction = 0.34 * redistFrac;
    } else if (row.supply_chain_stage === 'Hospitality & Weddings') {
      coldReduction = 0.08 * coldFrac;
      redistReduction = 0.38 * redistFrac;
    } else {
      // Household
      coldReduction = 0.05 * coldFrac;
      redistReduction = 0.16 * redistFrac;
    }

    const totalReduction = Math.min(1 - (1 - coldReduction) * (1 - redistReduction), 0.65);
    const saved = row.food_waste_tonnes * totalReduction;
    const projected = row.food_waste_tonnes - saved;
    const savedLakhs = row.economic_loss_inr_lakhs * totalReduction;
    const savedCo2 = row.co2_equivalent_tonnes * totalReduction;

    totalBase += row.food_waste_tonnes;
    totalProj += projected;
    totalSavedLakhs += savedLakhs;
    totalSavedCo2 += savedCo2;

    const agg = stageMap.get(row.supply_chain_stage) ?? {
      baseline: 0,
      projected: 0,
      saved: 0,
      savedLakhs: 0,
      savedCo2: 0,
    };
    agg.baseline += row.food_waste_tonnes;
    agg.projected += projected;
    agg.saved += saved;
    agg.savedLakhs += savedLakhs;
    agg.savedCo2 += savedCo2;
    stageMap.set(row.supply_chain_stage, agg);
  }

  const stage_breakdown: StageSimulationBreakdown[] = Array.from(stageMap.entries())
    .map(([stage, val]) => ({
      stage,
      baseline_tonnes: roundTo(val.baseline, 1),
      projected_tonnes: roundTo(val.projected, 1),
      saved_tonnes: roundTo(val.saved, 1),
      saved_inr_lakhs: roundTo(val.savedLakhs, 2),
      saved_inr: Math.round(val.savedLakhs * 100_000),
      saved_co2: roundTo(val.savedCo2, 1),
    }))
    .sort((a, b) => b.baseline_tonnes - a.baseline_tonnes);

  const foodSaved = totalBase - totalProj;
  const reductionPct = totalBase > 0 ? (foodSaved / totalBase) * 100 : 0;

  return {
    baseline_waste_tonnes: roundTo(totalBase, 1),
    projected_waste_tonnes: roundTo(totalProj, 1),
    food_saved_tonnes: roundTo(foodSaved, 1),
    reduction_pct: roundTo(reductionPct, 2),
    economic_saved_inr_lakhs: roundTo(totalSavedLakhs, 2),
    economic_saved_inr: Math.round(totalSavedLakhs * 100_000),
    co2_saved_tonnes: roundTo(totalSavedCo2, 1),
    stage_breakdown,
  };
}

export function pearsonCorrelation(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return 0;
  let meanX = 0;
  let meanY = 0;
  for (let i = 0; i < n; i++) {
    meanX += xs[i];
    meanY += ys[i];
  }
  meanX /= n;
  meanY /= n;

  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const den = Math.sqrt(denX * denY);
  return den === 0 ? 0 : roundTo(num / den, 3);
}

export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const escaped = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(escaped)) {
    return `"${escaped.replace(/"/g, '""')}"`;
  }
  return escaped;
}

export interface ParsedCsvSummary {
  row_count: number;
  total_waste_tonnes: number;
  total_economic_loss_inr: number;
  total_co2_tonnes: number;
  top_region: string;
  top_category: string;
  by_category: Array<{ food_category: string; waste_tonnes: number }>;
}

export function analyzeUploadedCsv(csvText: string): ParsedCsvSummary {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    throw new Error('CSV file must include a header row and at least one data row.');
  }

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const regionIdx = headers.indexOf('state') !== -1 ? headers.indexOf('state') : headers.indexOf('region');
  const categoryIdx = headers.indexOf('food_category');
  const wasteIdx = headers.indexOf('food_waste_tonnes');
  const inrLakhsIdx = headers.indexOf('economic_loss_inr_lakhs');
  const inrIdx = headers.indexOf('economic_loss_inr');
  const co2Idx = headers.indexOf('co2_equivalent_tonnes');

  if (regionIdx === -1 || categoryIdx === -1 || wasteIdx === -1) {
    throw new Error(
      'Missing required columns: state (or region), food_category, food_waste_tonnes.'
    );
  }

  let rowCount = 0;
  let totalWaste = 0;
  let totalInr = 0;
  let totalCo2 = 0;
  const byRegion = new Map<string, number>();
  const byCategory = new Map<string, number>();

  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split(',').map((cell) => cell.trim().replace(/^"|"$/g, ''));
    if (parts.length <= Math.max(regionIdx, categoryIdx, wasteIdx)) continue;

    const region = parts[regionIdx] || 'Unspecified';
    const category = parts[categoryIdx] || 'Uncategorized';
    const waste = Number(parts[wasteIdx]);
    if (!Number.isFinite(waste) || waste < 0) continue;

    const fallback = CATEGORY_FACTORS[category as keyof typeof CATEGORY_FACTORS] ?? {
      inrPerTonne: 65_000,
      co2PerTonne: 2.5,
    };
    const inrVal =
      inrLakhsIdx !== -1 && Number.isFinite(Number(parts[inrLakhsIdx]))
        ? Number(parts[inrLakhsIdx]) * 100_000
        : inrIdx !== -1 && Number.isFinite(Number(parts[inrIdx]))
          ? Number(parts[inrIdx])
          : waste * fallback.inrPerTonne;
    const co2Val =
      co2Idx !== -1 && Number.isFinite(Number(parts[co2Idx]))
        ? Number(parts[co2Idx])
        : waste * fallback.co2PerTonne;

    rowCount++;
    totalWaste += waste;
    totalInr += inrVal;
    totalCo2 += co2Val;
    byRegion.set(region, (byRegion.get(region) ?? 0) + waste);
    byCategory.set(category, (byCategory.get(category) ?? 0) + waste);
  }

  if (rowCount === 0) {
    throw new Error('No valid numeric rows were found in the uploaded CSV.');
  }

  const topRegion =
    Array.from(byRegion.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'N/A';
  const sortedCategories = Array.from(byCategory.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([food_category, waste_tonnes]) => ({
      food_category,
      waste_tonnes: roundTo(waste_tonnes, 2),
    }));

  return {
    row_count: rowCount,
    total_waste_tonnes: roundTo(totalWaste, 2),
    total_economic_loss_inr: Math.round(totalInr),
    total_co2_tonnes: roundTo(totalCo2, 2),
    top_region: topRegion,
    top_category: sortedCategories[0]?.food_category ?? 'N/A',
    by_category: sortedCategories,
  };
}
