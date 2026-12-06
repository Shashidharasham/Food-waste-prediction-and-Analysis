import { useState, type FormEvent } from 'react';
import PlotlyChart from '../components/PlotlyChart.tsx';
import {
  FOOD_CATEGORIES,
  INDIAN_STATES,
  STATE_REGION_MAP,
  SUPPLY_CHAIN_STAGES,
  URBAN_TIERS,
  type FoodCategory,
  type IndianState,
  type SupplyChainStage,
  type UrbanTier,
} from '../ml/constants.ts';
import type { PredictResponsePayload } from '../types/api.ts';

export default function PredictPage() {
  const [state, setState] = useState<IndianState>('Maharashtra');
  const [districtTier, setDistrictTier] = useState<UrbanTier>('Tier 1 Metro');
  const [foodCategory, setFoodCategory] = useState<FoodCategory>('Vegetables');
  const [stage, setStage] = useState<SupplyChainStage>('Cold Storage & Transit');
  const [year, setYear] = useState(2026);
  const [month, setMonth] = useState(7);
  const [foodHandled, setFoodHandled] = useState(950);
  const [coldStorage, setColdStorage] = useState(18500);
  const [coldDeficitPct, setColdDeficitPct] = useState(48.5);
  const [transitHours, setTransitHours] = useState(24.0);
  const [avgTemp, setAvgTemp] = useState(30.2);
  const [rainfallMm, setRainfallMm] = useState(285);
  const [festivalPeak, setFestivalPeak] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PredictResponsePayload | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch('/api/predict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          state,
          district_tier: districtTier,
          food_category: foodCategory,
          supply_chain_stage: stage,
          year: Number(year),
          month: Number(month),
          total_food_handled_tonnes: Number(foodHandled),
          cold_storage_capacity_mt: Number(coldStorage),
          cold_storage_deficit_pct: Number(coldDeficitPct),
          avg_transit_hours: Number(transitHours),
          avg_temp_c: Number(avgTemp),
          rainfall_mm: Number(rainfallMm),
          festival_wedding_peak: Number(festivalPeak),
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.detail || 'Prediction validation failed.');
      }
      setResult(payload as PredictResponsePayload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run prediction.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#11181C]">
          Live ML Food Waste Predictor
        </h1>
        <p className="mt-1 text-sm text-[#526066]">
          Forecast monthly waste tonnes, INR economic loss, and CO₂ impact using the production model trained on all 20,000 Indian state records with SHAP feature attribution and SQLite logging.
        </p>
      </div>

      <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Input Form Panel */}
        <article className="rounded-xl border border-[#E4E7EC] bg-white p-5 xl:col-span-5">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-[#11181C]">
              Scenario Parameters
            </h2>
            <p className="text-xs text-[#526066]">
              Zone automatically mapped: <span className="font-semibold text-[#11181C]">{STATE_REGION_MAP[state]}</span>
            </p>
          </div>

          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="block text-xs font-medium text-[#526066]">
                Indian State (28)
              </span>
              <select
                value={state}
                onChange={(e) => setState(e.target.value as IndianState)}
                className="w-full rounded-lg border border-[#E4E7EC] bg-white px-3 py-2 text-sm text-[#11181C]"
              >
                {INDIAN_STATES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-xs font-medium text-[#526066]">
                District Tier
              </span>
              <select
                value={districtTier}
                onChange={(e) => setDistrictTier(e.target.value as UrbanTier)}
                className="w-full rounded-lg border border-[#E4E7EC] bg-white px-3 py-2 text-sm text-[#11181C]"
              >
                {URBAN_TIERS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-xs font-medium text-[#526066]">
                Food Category
              </span>
              <select
                value={foodCategory}
                onChange={(e) => setFoodCategory(e.target.value as FoodCategory)}
                className="w-full rounded-lg border border-[#E4E7EC] bg-white px-3 py-2 text-sm text-[#11181C]"
              >
                {FOOD_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-xs font-medium text-[#526066]">
                Supply-Chain Stage
              </span>
              <select
                value={stage}
                onChange={(e) => setStage(e.target.value as SupplyChainStage)}
                className="w-full rounded-lg border border-[#E4E7EC] bg-white px-3 py-2 text-sm text-[#11181C]"
              >
                {SUPPLY_CHAIN_STAGES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-xs font-medium text-[#526066]">
                Year (2020–2035)
              </span>
              <input
                type="number"
                min={2020}
                max={2035}
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                required
                className="w-full rounded-lg border border-[#E4E7EC] bg-white px-3 py-2 font-mono text-sm text-[#11181C]"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-xs font-medium text-[#526066]">
                Month (1–12)
              </span>
              <input
                type="number"
                min={1}
                max={12}
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
                required
                className="w-full rounded-lg border border-[#E4E7EC] bg-white px-3 py-2 font-mono text-sm text-[#11181C]"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-xs font-medium text-[#526066]">
                Total Food Handled (t)
              </span>
              <input
                type="number"
                min={5}
                max={25000}
                step="any"
                value={foodHandled}
                onChange={(e) => setFoodHandled(Number(e.target.value))}
                required
                className="w-full rounded-lg border border-[#E4E7EC] bg-white px-3 py-2 font-mono text-sm text-[#11181C]"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-xs font-medium text-[#526066]">
                Cold Storage Capacity (MT)
              </span>
              <input
                type="number"
                min={10}
                max={150000}
                step="any"
                value={coldStorage}
                onChange={(e) => setColdStorage(Number(e.target.value))}
                required
                className="w-full rounded-lg border border-[#E4E7EC] bg-white px-3 py-2 font-mono text-sm text-[#11181C]"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-xs font-medium text-[#526066]">
                Cold-Storage Deficit (%)
              </span>
              <input
                type="number"
                min={0}
                max={100}
                step="any"
                value={coldDeficitPct}
                onChange={(e) => setColdDeficitPct(Number(e.target.value))}
                required
                className="w-full rounded-lg border border-[#E4E7EC] bg-white px-3 py-2 font-mono text-sm text-[#11181C]"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-xs font-medium text-[#526066]">
                Avg Transit Hours
              </span>
              <input
                type="number"
                min={0.5}
                max={120}
                step="any"
                value={transitHours}
                onChange={(e) => setTransitHours(Number(e.target.value))}
                required
                className="w-full rounded-lg border border-[#E4E7EC] bg-white px-3 py-2 font-mono text-sm text-[#11181C]"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-xs font-medium text-[#526066]">
                Avg Temperature (°C)
              </span>
              <input
                type="number"
                min={-10}
                max={52}
                step="any"
                value={avgTemp}
                onChange={(e) => setAvgTemp(Number(e.target.value))}
                required
                className="w-full rounded-lg border border-[#E4E7EC] bg-white px-3 py-2 font-mono text-sm text-[#11181C]"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-xs font-medium text-[#526066]">
                Rainfall (mm)
              </span>
              <input
                type="number"
                min={0}
                max={1500}
                step="any"
                value={rainfallMm}
                onChange={(e) => setRainfallMm(Number(e.target.value))}
                required
                className="w-full rounded-lg border border-[#E4E7EC] bg-white px-3 py-2 font-mono text-sm text-[#11181C]"
              />
            </label>

            <label className="space-y-1 sm:col-span-2">
              <span className="block text-xs font-medium text-[#526066]">
                Festival / Wedding Season Peak
              </span>
              <select
                value={festivalPeak}
                onChange={(e) => setFestivalPeak(Number(e.target.value))}
                className="w-full rounded-lg border border-[#E4E7EC] bg-white px-3 py-2 text-sm text-[#11181C]"
              >
                <option value={0}>Standard Month (0)</option>
                <option value={1}>Festival / Wedding Peak Month (1)</option>
              </select>
            </label>

            <div className="pt-1 sm:col-span-2">
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#115E59] disabled:opacity-50"
              >
                {submitting ? 'Running Inference & SHAP...' : 'Predict Waste & Compute SHAP'}
              </button>
            </div>
          </form>

          {error && (
            <p className="mt-3 text-xs font-medium text-[#B91C1C]" role="alert">
              {error}
            </p>
          )}
        </article>

        {/* Results & SHAP Panel */}
        <article className="flex flex-col rounded-xl border border-[#E4E7EC] bg-white p-5 xl:col-span-7">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-[#11181C]">
              Prediction Output &amp; SHAP Feature Attribution
            </h2>
            <p className="text-xs text-[#526066]">
              Crimson bars push predicted waste higher than baseline; emerald bars reduce predicted waste
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 border-b border-[#E4E7EC] pb-4 sm:grid-cols-3">
            <div>
              <p className="text-xs text-[#526066]">Predicted Food Waste</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#11181C] tabular-nums">
                {result
                  ? `${result.predicted_waste_tonnes.toLocaleString('en-IN', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })} t`
                  : '—'}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#526066]">Estimated Economic Loss (INR)</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#11181C] tabular-nums">
                {result
                  ? `₹${result.predicted_economic_loss_inr_lakhs.toLocaleString('en-IN', {
                      minimumFractionDigits: 1,
                      maximumFractionDigits: 1,
                    })} L`
                  : '—'}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#526066]">CO₂e Emissions Impact</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#11181C] tabular-nums">
                {result
                  ? `${result.predicted_co2_tonnes.toLocaleString('en-IN', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })} t`
                  : '—'}
              </p>
            </div>
          </div>

          {result ? (
            <div className="mt-4 flex-1 space-y-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-[#526066]">
                <span className="font-semibold text-[#15803D]">
                  Logged to SQLite #{result.record_id}
                </span>
                <span>Model: {result.model_name}</span>
                <span>Cold-Storage Deficit: {result.cold_storage_deficit_pct.toFixed(1)}%</span>
                <span>Expected Baseline: {result.expected_base_value} t</span>
              </div>
              <PlotlyChart
                figure={result.shap_chart}
                minHeight={340}
                ariaLabel="Horizontal SHAP feature attribution bar chart showing positive and negative drivers"
              />
            </div>
          ) : (
            <div className="mt-4 flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-[#E4E7EC] bg-[#F7F9F8] p-8 text-center">
              <p className="text-sm font-medium text-[#11181C]">
                Ready for real-time Indian state ML inference
              </p>
              <p className="mt-1 max-w-md text-xs text-[#526066]">
                Adjust state, food handled volume, transit hours, monsoon rainfall, and cold-storage deficit on the left, then run prediction to log results into SQLite and inspect SHAP values.
              </p>
            </div>
          )}
        </article>
      </section>
    </div>
  );
}
