import { useEffect, useState } from 'react';
import PlotlyChart from '../components/PlotlyChart.tsx';
import { FOOD_CATEGORIES, INDIAN_STATES, REGIONS } from '../ml/constants.ts';
import type { SavedScenarioRow, SimulateResponsePayload } from '../types/api.ts';

function formatInrCroresFromLakhs(lakhs: number): string {
  const crores = lakhs / 100;
  if (crores >= 1) {
    return `₹${crores.toLocaleString('en-IN', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })} Cr`;
  }
  return `₹${lakhs.toLocaleString('en-IN', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })} L`;
}

export default function SimulatorPage() {
  const [coldPct, setColdPct] = useState(25);
  const [redistPct, setRedistPct] = useState(20);
  const [stateFilter, setStateFilter] = useState('All');
  const [regionFilter, setRegionFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [scenarioName, setScenarioName] = useState('');

  const [result, setResult] = useState<SimulateResponsePayload | null>(null);
  const [scenarios, setScenarios] = useState<SavedScenarioRow[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function fetchSimulation(saveScenario: boolean) {
    if (saveScenario) setSaving(true);
    try {
      const response = await fetch('/api/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cold_storage_expansion_pct: coldPct,
          surplus_redistribution_pct: redistPct,
          state_filter: stateFilter,
          region_filter: regionFilter,
          category_filter: categoryFilter,
          save_scenario: saveScenario,
          scenario_name: scenarioName.trim() || undefined,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.detail || 'Simulation request failed.');
      }
      setResult(payload as SimulateResponsePayload);
      if (saveScenario && payload.saved_scenario_id) {
        setStatusMessage(
          `Saved scenario #${payload.saved_scenario_id} to SQLite.`
        );
        setScenarioName('');
        loadSavedScenarios();
      }
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? `Error: ${err.message}` : 'Simulation error.'
      );
    } finally {
      if (saveScenario) setSaving(false);
    }
  }

  function loadSavedScenarios() {
    fetch('/api/scenarios')
      .then((res) => res.json())
      .then((payload: { scenarios: SavedScenarioRow[] }) => {
        setScenarios(payload.scenarios ?? []);
      })
      .catch(() => {});
  }

  useEffect(() => {
    loadSavedScenarios();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetchSimulation(false);
    }, 90);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coldPct, redistPct, stateFilter, regionFilter, categoryFilter]);

  const scopeDisplay =
    stateFilter !== 'All'
      ? stateFilter
      : regionFilter !== 'All'
        ? `${regionFilter} Zone`
        : 'All 28 States';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#11181C]">
          Policy Intervention Simulator
        </h1>
        <p className="mt-1 text-sm text-[#526066]">
          Model projected 2026 annual food, INR, and CO₂ savings across India&apos;s 28 states from cold-storage infrastructure expansion and surplus redistribution programs.
        </p>
      </div>

      <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Controls Column */}
        <article className="rounded-xl border border-[#E4E7EC] bg-white p-5 xl:col-span-4">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-[#11181C]">
              Intervention Controls
            </h2>
            <p className="text-xs text-[#526066]">
              Adjust sliders to recalculate stage-level reductions in real time
            </p>
          </div>

          <div className="space-y-4">
            <label className="block space-y-1">
              <span className="block text-xs font-medium text-[#526066]">
                Indian State Scope (28 States)
              </span>
              <select
                value={stateFilter}
                onChange={(e) => {
                  setStateFilter(e.target.value);
                  if (e.target.value !== 'All') setRegionFilter('All');
                }}
                className="w-full rounded-lg border border-[#E4E7EC] bg-white px-3 py-2 text-sm text-[#11181C]"
              >
                <option value="All">All 28 States</option>
                {INDIAN_STATES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="block text-xs font-medium text-[#526066]">
                Geographic Zone Scope
              </span>
              <select
                value={regionFilter}
                onChange={(e) => {
                  setRegionFilter(e.target.value);
                  if (e.target.value !== 'All') setStateFilter('All');
                }}
                className="w-full rounded-lg border border-[#E4E7EC] bg-white px-3 py-2 text-sm text-[#11181C]"
              >
                <option value="All">All 6 Zones</option>
                {REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="block text-xs font-medium text-[#526066]">
                Food Category Scope
              </span>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full rounded-lg border border-[#E4E7EC] bg-white px-3 py-2 text-sm text-[#11181C]"
              >
                <option value="All">All 7 Categories</option>
                {FOOD_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="cold-slider" className="font-medium text-[#526066]">
                  Cold-Storage Expansion
                </label>
                <span className="font-mono font-semibold text-[#11181C]">
                  {coldPct}%
                </span>
              </div>
              <input
                id="cold-slider"
                type="range"
                min={0}
                max={100}
                step={5}
                value={coldPct}
                onChange={(e) => setColdPct(Number(e.target.value))}
                className="w-full accent-[#0F766E]"
              />
              <p className="text-[11px] text-[#526066]">
                Reduces upstream spoilage in Post-Harvest and Cold Storage &amp; Transit.
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="redist-slider" className="font-medium text-[#526066]">
                  Surplus Redistribution
                </label>
                <span className="font-mono font-semibold text-[#11181C]">
                  {redistPct}%
                </span>
              </div>
              <input
                id="redist-slider"
                type="range"
                min={0}
                max={100}
                step={5}
                value={redistPct}
                onChange={(e) => setRedistPct(Number(e.target.value))}
                className="w-full accent-[#0F766E]"
              />
              <p className="text-[11px] text-[#526066]">
                Redirects edible Retail &amp; Mandi and Hospitality &amp; Weddings surplus to food banks.
              </p>
            </div>

            <div className="space-y-2 border-t border-[#E4E7EC] pt-4">
              <label className="block space-y-1">
                <span className="block text-xs font-medium text-[#526066]">
                  Scenario Name (Optional)
                </span>
                <input
                  type="text"
                  maxLength={100}
                  value={scenarioName}
                  onChange={(e) => setScenarioName(e.target.value)}
                  placeholder="e.g. 2026 PMKSY Cold-Chain Target"
                  className="w-full rounded-lg border border-[#E4E7EC] bg-white px-3 py-2 text-sm text-[#11181C]"
                />
              </label>

              <button
                type="button"
                disabled={saving}
                onClick={() => fetchSimulation(true)}
                className="w-full rounded-lg bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#115E59] disabled:opacity-50"
              >
                {saving ? 'Saving Scenario...' : 'Save Scenario to SQLite'}
              </button>
              {statusMessage && (
                <p className="text-xs text-[#15803D]" role="status">
                  {statusMessage}
                </p>
              )}
            </div>
          </div>
        </article>

        {/* Results Column */}
        <article className="rounded-xl border border-[#E4E7EC] bg-white p-5 xl:col-span-8">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-[#11181C]">
              Projected Annual Reduction (2026 Baseline)
            </h2>
            <p className="text-xs text-[#526066]">
              Scope: {scopeDisplay} · {categoryFilter === 'All' ? 'All Categories' : categoryFilter}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 border-b border-[#E4E7EC] pb-4 sm:grid-cols-3">
            <div>
              <p className="text-xs text-[#526066]">Food Waste Prevented</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#15803D] tabular-nums">
                {result
                  ? `${Math.round(result.food_saved_tonnes).toLocaleString('en-IN')} t`
                  : '—'}
              </p>
              <p className="mt-0.5 font-mono text-xs text-[#526066]">
                {result ? `${result.reduction_pct.toFixed(1)}% below baseline` : ''}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#526066]">Economic Value Saved (INR)</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#11181C] tabular-nums">
                {result
                  ? formatInrCroresFromLakhs(result.economic_saved_inr_lakhs)
                  : '—'}
              </p>
              <p className="mt-0.5 text-xs text-[#526066]">Annual avoided loss</p>
            </div>
            <div>
              <p className="text-xs text-[#526066]">CO₂e Mitigated</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#11181C] tabular-nums">
                {result
                  ? `${Math.round(result.co2_saved_tonnes).toLocaleString('en-IN')} t`
                  : '—'}
              </p>
              <p className="mt-0.5 text-xs text-[#526066]">Annual emissions avoided</p>
            </div>
          </div>

          <div className="mt-4">
            {result ? (
              <PlotlyChart
                figure={result.comparison_chart}
                minHeight={370}
                ariaLabel="Grouped bar chart comparing baseline annual waste versus post-intervention projected waste by supply-chain stage"
              />
            ) : (
              <div className="h-[370px] animate-pulse rounded-lg bg-[#F1F4F3]" />
            )}
          </div>
        </article>
      </section>

      {/* Saved Scenarios Table */}
      <article className="rounded-xl border border-[#E4E7EC] bg-white p-5">
        <div className="mb-3">
          <h2 className="text-base font-semibold text-[#11181C]">
            Saved Policy Scenarios (SQLite)
          </h2>
          <p className="text-xs text-[#526066]">
            Persisted what-if runs for comparing Indian state and national investment strategies
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E4E7EC] text-xs font-semibold text-[#526066]">
                <th className="py-2.5 pr-4">Scenario Name</th>
                <th className="px-3 py-2.5">Scope</th>
                <th className="px-3 py-2.5 text-right">Cold Storage</th>
                <th className="px-3 py-2.5 text-right">Redistribution</th>
                <th className="px-3 py-2.5 text-right">Food Saved (t)</th>
                <th className="px-3 py-2.5 text-right">INR Saved</th>
                <th className="py-2.5 pl-3 text-right">CO₂ Saved (t)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E7EC]">
              {scenarios.length > 0 ? (
                scenarios.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 pr-4 font-medium text-[#11181C]">
                      {s.scenario_name}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-[#526066]">
                      {s.region_filter} / {s.category_filter}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      +{s.cold_storage_expansion_pct}%
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      +{s.surplus_redistribution_pct}%
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#15803D]">
                      {Math.round(s.food_saved_tonnes).toLocaleString('en-IN')}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      ₹{(s.economic_saved_inr / 1e7).toFixed(1)} Cr
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums">
                      {Math.round(s.co2_saved_tonnes).toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={7}
                    className="py-6 text-center text-xs text-[#526066]"
                  >
                    No saved scenarios yet. Adjust the sliders above and click &ldquo;Save Scenario to SQLite&rdquo;.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </article>
    </div>
  );
}
