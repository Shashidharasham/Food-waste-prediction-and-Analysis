import { useEffect, useState } from 'react';
import PlotlyChart from '../components/PlotlyChart.tsx';
import type { DashboardPayload } from '../types/api.ts';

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

export default function DashboardPage() {
  const [year, setYear] = useState('All');
  const [region, setRegion] = useState('All');
  const [stateFilter, setStateFilter] = useState('All');
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    const params = new URLSearchParams({ year, region, state: stateFilter });
    fetch(`/api/dashboard?${params.toString()}`)
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load overview metrics.');
        return res.json() as Promise<DashboardPayload>;
      })
      .then((payload) => {
        if (active) {
          setData(payload);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [year, region, stateFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#11181C]">
            India Supply-Chain Food Waste Overview
          </h1>
          <p className="mt-1 text-sm text-[#526066]">
            20,000 monthly SQLite records across 28 Indian states, 6 zones, 3 district tiers, 7 food categories, and 5 supply-chain stages (2020–2026).
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 whitespace-nowrap text-xs font-medium text-[#526066]">
            <span>Year</span>
            <select
              aria-label="Filter dashboard by year"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="rounded-lg border border-[#E4E7EC] bg-white px-2.5 py-2 text-xs font-medium text-[#11181C]"
            >
              <option value="All">All Years</option>
              {(data?.filters.years ?? [2020, 2021, 2022, 2023, 2024, 2025, 2026]).map(
                (y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                )
              )}
            </select>
          </label>

          <label className="flex items-center gap-2 whitespace-nowrap text-xs font-medium text-[#526066]">
            <span>Zone</span>
            <select
              aria-label="Filter dashboard by Indian zone"
              value={region}
              onChange={(e) => {
                setRegion(e.target.value);
                setStateFilter('All');
              }}
              className="rounded-lg border border-[#E4E7EC] bg-white px-2.5 py-2 text-xs font-medium text-[#11181C]"
            >
              <option value="All">All 6 Zones</option>
              {(data?.filters.regions ?? []).map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-2 whitespace-nowrap text-xs font-medium text-[#526066]">
            <span>State</span>
            <select
              aria-label="Filter dashboard by Indian state"
              value={stateFilter}
              onChange={(e) => {
                setStateFilter(e.target.value);
                setRegion('All');
              }}
              className="rounded-lg border border-[#E4E7EC] bg-white px-2.5 py-2 text-xs font-medium text-[#11181C]"
            >
              <option value="All">All 28 States</option>
              {(data?.filters.states ?? []).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#B91C1C]/30 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      {/* KPI Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-xl border border-[#E4E7EC] bg-white p-5">
          <p className="text-xs font-medium text-[#526066]">Total Food Waste</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#11181C] tabular-nums">
            {loading || !data
              ? '—'
              : `${data.kpis.total_waste_tonnes.toLocaleString('en-IN')} t`}
          </p>
          <p className="mt-1 font-mono text-xs text-[#526066] tabular-nums">
            {data
              ? `${data.kpis.record_count.toLocaleString('en-IN')} / ${data.kpis.database_record_count.toLocaleString('en-IN')} SQLite records`
              : 'Loading SQLite dataset...'}
          </p>
        </article>

        <article className="rounded-xl border border-[#E4E7EC] bg-white p-5">
          <p className="text-xs font-medium text-[#526066]">Economic Loss (INR)</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#11181C] tabular-nums">
            {loading || !data
              ? '—'
              : formatInrCroresFromLakhs(data.kpis.total_economic_loss_inr_lakhs)}
          </p>
          <p className="mt-1 text-xs text-[#526066]">
            Direct farmgate-to-plate valuation (₹)
          </p>
        </article>

        <article className="rounded-xl border border-[#E4E7EC] bg-white p-5">
          <p className="text-xs font-medium text-[#526066]">CO₂ Equivalent Impact</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#11181C] tabular-nums">
            {loading || !data
              ? '—'
              : `${data.kpis.total_co2_tonnes.toLocaleString('en-IN')} t`}
          </p>
          <p className="mt-1 text-xs text-[#526066]">
            Lifecycle emissions (tCO₂e)
          </p>
        </article>

        <article className="rounded-xl border border-[#E4E7EC] bg-white p-5">
          <p className="text-xs font-medium text-[#526066]">Selected ML Pipeline</p>
          <p className="mt-2 text-2xl font-bold text-[#0F766E]">
            {loading || !data ? '—' : data.kpis.best_model}
          </p>
          <p className="mt-1 font-mono text-xs text-[#526066] tabular-nums">
            {data
              ? `Holdout R² ${data.kpis.best_r2.toFixed(4)} · RMSE ${data.kpis.best_rmse} t`
              : 'Evaluating chronological split...'}
          </p>
        </article>
      </section>

      {/* Primary Charts */}
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <article className="rounded-xl border border-[#E4E7EC] bg-white p-5">
          <div className="mb-3">
            <h2 className="text-base font-semibold text-[#11181C]">
              Top Indian States by Food Waste &amp; CO₂e Impact
            </h2>
            <p className="text-xs text-[#526066]">
              Cumulative metric tonnes across active state/zone filter scope (top 10 states)
            </p>
          </div>
          {data ? (
            <PlotlyChart
              figure={data.charts.regional_overview}
              minHeight={365}
              ariaLabel="Grouped bar chart of food waste tonnes and CO2 equivalent impact across top Indian states"
            />
          ) : (
            <div className="h-[365px] animate-pulse rounded-lg bg-[#F1F4F3]" />
          )}
        </article>

        <article className="rounded-xl border border-[#E4E7EC] bg-white p-5">
          <div className="mb-3">
            <h2 className="text-base font-semibold text-[#11181C]">
              Economic Loss by Food Category
            </h2>
            <p className="text-xs text-[#526066]">
              Total direct economic impact in ₹ Crores across 7 Indian food commodity groups
            </p>
          </div>
          {data ? (
            <PlotlyChart
              figure={data.charts.category_loss}
              minHeight={365}
              ariaLabel="Horizontal bar chart of total INR Crores economic loss by Indian food category"
            />
          ) : (
            <div className="h-[365px] animate-pulse rounded-lg bg-[#F1F4F3]" />
          )}
        </article>
      </section>

      {/* Model Benchmarks Table */}
      <article className="rounded-xl border border-[#E4E7EC] bg-white p-5">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-[#11181C]">
            Chronological Model Benchmark Comparison (2025–2026 Holdout)
          </h2>
          <p className="text-xs text-[#526066]">
            Trained on 2020–2024 ({data ? data.train_rows.toLocaleString('en-IN') : '14,272'} rows) and evaluated on 2025–2026 ({data ? data.test_rows.toLocaleString('en-IN') : '5,728'} rows) from SQLite using transit, climate, cold-chain deficit, and demographic features.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E4E7EC] text-xs font-semibold text-[#526066]">
                <th className="py-2.5 pr-4">Model Architecture</th>
                <th className="px-4 py-2.5 text-right">RMSE (Tonnes)</th>
                <th className="px-4 py-2.5 text-right">MAE (Tonnes)</th>
                <th className="px-4 py-2.5 text-right">R² Score</th>
                <th className="py-2.5 pl-4">Deployment Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E7EC]">
              {(data?.benchmarks ?? []).map((row) => {
                const isBest = row.model_name === data?.kpis.best_model;
                return (
                  <tr
                    key={row.model_name}
                    className={isBest ? 'bg-[#F0FDF4]/60' : undefined}
                  >
                    <td className="py-3 pr-4 font-medium text-[#11181C]">
                      {row.model_name}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#11181C]">
                      {row.rmse.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#11181C]">
                      {row.mae.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#11181C]">
                      {row.r2.toFixed(4)}
                    </td>
                    <td className="py-3 pl-4 text-xs font-medium">
                      {isBest ? (
                        <span className="text-[#15803D]">
                          Active Production Pipeline
                        </span>
                      ) : (
                        <span className="text-[#526066]">Benchmarked Baseline</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </article>
    </div>
  );
}
