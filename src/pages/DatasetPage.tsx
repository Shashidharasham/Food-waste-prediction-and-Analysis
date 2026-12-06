import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  FileSpreadsheet,
  Search,
  Table2,
} from 'lucide-react';
import type { DatasetPagePayload } from '../types/api.ts';

function formatCroresFromLakhs(lakhs: number): string {
  const crores = lakhs / 100;
  return `₹${crores.toLocaleString('en-IN', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })} Cr`;
}

export default function DatasetPage() {
  const [data, setData] = useState<DatasetPagePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'records' | 'schema'>('records');

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState('All');
  const [regionFilter, setRegionFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [stageFilter, setStageFilter] = useState('All');
  const [yearFilter, setYearFilter] = useState('All');
  const [seasonFilter, setSeasonFilter] = useState('All');

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
      state: stateFilter,
      region: regionFilter,
      food_category: categoryFilter,
      supply_chain_stage: stageFilter,
      year: yearFilter,
      season: seasonFilter,
      q: search.trim(),
    });

    fetch(`/api/dataset?${params.toString()}`)
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load dataset records from SQLite.');
        return res.json() as Promise<DatasetPagePayload>;
      })
      .then((payload) => {
        if (active) {
          setData(payload);
          setLoading(false);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to query dataset.');
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [
    page,
    limit,
    search,
    stateFilter,
    regionFilter,
    categoryFilter,
    stageFilter,
    yearFilter,
    seasonFilter,
  ]);

  function resetFilters() {
    setSearch('');
    setStateFilter('All');
    setRegionFilter('All');
    setCategoryFilter('All');
    setStageFilter('All');
    setYearFilter('All');
    setSeasonFilter('All');
    setPage(1);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#11181C]">
            Indian Food Waste Dataset
          </h1>
          <p className="mt-1 text-sm text-[#526066]">
            Dedicated block for{' '}
            <span className="font-mono text-xs text-[#11181C]">
              dataset/indian_state_food_waste_20000.csv
            </span>{' '}
            loaded into SQLite and powering all ML models, analytics, and policy simulations.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <a
            href="/api/dataset/download"
            download="indian_state_food_waste_20000.csv"
            className="inline-flex items-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#115E59]"
          >
            <Download className="h-4 w-4" />
            <span>Download Full CSV (20,000 Rows)</span>
          </a>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#B91C1C]/30 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      {/* Dataset Summary KPI Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-xl border border-[#E4E7EC] bg-white p-5">
          <p className="text-xs font-medium text-[#526066]">Total SQLite Rows</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#11181C] tabular-nums">
            {data ? data.summary.total_records.toLocaleString('en-IN') : '20,000'}
          </p>
          <p className="mt-1 font-mono text-xs text-[#526066]">
            {data
              ? `${data.summary.column_count} columns · ${data.summary.year_range}`
              : '25 columns · 2020–2026'}
          </p>
        </article>

        <article className="rounded-xl border border-[#E4E7EC] bg-white p-5">
          <p className="text-xs font-medium text-[#526066]">Geographic Coverage</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#11181C] tabular-nums">
            {data ? `${data.summary.state_count} States` : '28 States'}
          </p>
          <p className="mt-1 text-xs text-[#526066]">
            {data
              ? `${data.summary.region_count} zones · ${data.summary.category_count} food categories`
              : '6 zones · 7 food categories'}
          </p>
        </article>

        <article className="rounded-xl border border-[#E4E7EC] bg-white p-5">
          <p className="text-xs font-medium text-[#526066]">Cumulative Waste &amp; Loss</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#11181C] tabular-nums">
            {data
              ? formatCroresFromLakhs(data.summary.total_economic_loss_inr_lakhs)
              : '—'}
          </p>
          <p className="mt-1 font-mono text-xs text-[#526066] tabular-nums">
            {data
              ? `${Math.round(data.summary.total_waste_tonnes).toLocaleString('en-IN')} t total waste`
              : 'Loading totals...'}
          </p>
        </article>

        <article className="rounded-xl border border-[#E4E7EC] bg-white p-5">
          <p className="text-xs font-medium text-[#526066]">Mean Waste &amp; Cold Deficit</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#0F766E] tabular-nums">
            {data ? `${data.summary.avg_waste_percentage.toFixed(1)}%` : '—'}
          </p>
          <p className="mt-1 font-mono text-xs text-[#526066] tabular-nums">
            {data
              ? `Avg cold-storage deficit ${data.summary.avg_cold_storage_deficit_pct.toFixed(1)}%`
              : 'Cold-chain benchmark'}
          </p>
        </article>
      </section>

      {/* Main Dataset Workspace Panel */}
      <article className="rounded-xl border border-[#E4E7EC] bg-white">
        {/* Tabs + View Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E7EC] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('records')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors ${
                activeTab === 'records'
                  ? 'bg-[#0F766E] text-white'
                  : 'text-[#526066] hover:bg-[#F1F4F3] hover:text-[#11181C]'
              }`}
            >
              <Table2 className="h-4 w-4" />
              <span>Records Explorer</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('schema')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors ${
                activeTab === 'schema'
                  ? 'bg-[#0F766E] text-white'
                  : 'text-[#526066] hover:bg-[#F1F4F3] hover:text-[#11181C]'
              }`}
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>Schema &amp; Columns (25)</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs text-[#526066]">
            <Database className="h-3.5 w-3.5 text-[#0F766E]" />
            <span className="font-mono">
              SQLite table: food_waste_records
            </span>
          </div>
        </div>

        {activeTab === 'records' ? (
          <div>
            {/* Filter Controls */}
            <div className="flex flex-wrap items-center gap-2.5 border-b border-[#E4E7EC] bg-[#FAFBFB] p-4">
              <div className="relative min-w-[210px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#526066]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search ID, state, category..."
                  aria-label="Search dataset rows"
                  className="w-full rounded-lg border border-[#E4E7EC] bg-white py-2 pl-9 pr-3 text-xs text-[#11181C] placeholder:text-[#526066]/70 focus:border-[#0F766E] focus:outline-none"
                />
              </div>

              <select
                aria-label="Filter dataset by Indian state"
                value={stateFilter}
                onChange={(e) => {
                  setStateFilter(e.target.value);
                  setPage(1);
                }}
                className="min-w-[140px] rounded-lg border border-[#E4E7EC] bg-white px-2.5 py-2 text-xs text-[#11181C]"
              >
                <option value="All">All 28 States</option>
                {(data?.filters.states ?? []).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter dataset by zone"
                value={regionFilter}
                onChange={(e) => {
                  setRegionFilter(e.target.value);
                  setPage(1);
                }}
                className="min-w-[120px] rounded-lg border border-[#E4E7EC] bg-white px-2.5 py-2 text-xs text-[#11181C]"
              >
                <option value="All">All 6 Zones</option>
                {(data?.filters.regions ?? []).map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter dataset by food category"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
                className="min-w-[138px] rounded-lg border border-[#E4E7EC] bg-white px-2.5 py-2 text-xs text-[#11181C]"
              >
                <option value="All">All Categories</option>
                {(data?.filters.categories ?? []).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter dataset by supply-chain stage"
                value={stageFilter}
                onChange={(e) => {
                  setStageFilter(e.target.value);
                  setPage(1);
                }}
                className="min-w-[142px] rounded-lg border border-[#E4E7EC] bg-white px-2.5 py-2 text-xs text-[#11181C]"
              >
                <option value="All">All Stages</option>
                {(data?.filters.stages ?? []).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter dataset by year"
                value={yearFilter}
                onChange={(e) => {
                  setYearFilter(e.target.value);
                  setPage(1);
                }}
                className="min-w-[104px] rounded-lg border border-[#E4E7EC] bg-white px-2.5 py-2 text-xs text-[#11181C]"
              >
                <option value="All">All Years</option>
                {(data?.filters.years ?? []).map((y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={resetFilters}
                className="shrink-0 rounded-lg border border-[#E4E7EC] bg-white px-3 py-2 text-xs font-medium text-[#526066] hover:bg-[#F1F4F3] hover:text-[#11181C]"
              >
                Reset
              </button>
            </div>

            {/* Active filter status bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E7EC] px-5 py-2.5 text-xs text-[#526066]">
              <span className="font-mono tabular-nums">
                Showing{' '}
                {data
                  ? `${data.rows.length} of ${data.pagination.total_filtered.toLocaleString('en-IN')} matching rows`
                  : 'loading...'}
              </span>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1.5">
                  <span>Season</span>
                  <select
                    aria-label="Filter dataset by season"
                    value={seasonFilter}
                    onChange={(e) => {
                      setSeasonFilter(e.target.value);
                      setPage(1);
                    }}
                    className="rounded border border-[#E4E7EC] bg-white px-2 py-1 text-xs text-[#11181C]"
                  >
                    <option value="All">All</option>
                    {(data?.filters.seasons ?? []).map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-1.5">
                  <span>Rows / page</span>
                  <select
                    aria-label="Rows per page"
                    value={limit}
                    onChange={(e) => {
                      setLimit(Number(e.target.value));
                      setPage(1);
                    }}
                    className="rounded border border-[#E4E7EC] bg-white px-2 py-1 text-xs text-[#11181C]"
                  >
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                  </select>
                </label>
              </div>
            </div>

            {/* Data Table */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E4E7EC] bg-[#FAFBFB] text-[#526066]">
                    <th className="whitespace-nowrap px-4 py-2.5 font-semibold">Record ID</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Date</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-semibold">State</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Zone</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-semibold">District Tier</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Category</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Stage</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">
                      Handled (t)
                    </th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">
                      Waste (%)
                    </th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">
                      Waste (t)
                    </th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">
                      Loss (₹ L)
                    </th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">
                      CO₂e (t)
                    </th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">
                      Cold Deficit
                    </th>
                    <th className="whitespace-nowrap px-4 py-2.5 text-right font-semibold">
                      Temp / Rain
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7EC]">
                  {loading && !data ? (
                    <tr>
                      <td colSpan={14} className="px-5 py-10 text-center text-[#526066]">
                        Querying 20,000 SQLite records...
                      </td>
                    </tr>
                  ) : data && data.rows.length > 0 ? (
                    data.rows.map((row) => (
                      <tr
                        key={row.record_id}
                        className="transition-colors hover:bg-[#F7F9F8]"
                      >
                        <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[#526066]">
                          {row.record_id}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[#526066]">
                          {row.date}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-medium text-[#11181C]">
                          {row.state}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-[#526066]">
                          {row.region}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-[#526066]">
                          {row.district_tier}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-[#11181C]">
                          {row.food_category}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-[#526066]">
                          {row.supply_chain_stage}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums text-[#526066]">
                          {row.total_food_handled_tonnes.toLocaleString('en-IN', {
                            minimumFractionDigits: 1,
                            maximumFractionDigits: 1,
                          })}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums text-[#526066]">
                          {row.waste_percentage.toFixed(1)}%
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-medium tabular-nums text-[#11181C]">
                          {row.food_waste_tonnes.toLocaleString('en-IN', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums text-[#11181C]">
                          ₹{row.economic_loss_inr_lakhs.toFixed(2)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums text-[#526066]">
                          {row.co2_equivalent_tonnes.toLocaleString('en-IN', {
                            minimumFractionDigits: 1,
                            maximumFractionDigits: 1,
                          })}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums text-[#526066]">
                          {row.cold_storage_deficit_pct.toFixed(1)}%
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono tabular-nums text-[#526066]">
                          {row.avg_temp_c.toFixed(1)}°C / {row.rainfall_mm.toFixed(0)}mm
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={14} className="px-5 py-10 text-center text-[#526066]">
                        No dataset rows match your active filter criteria.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            {data && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E7EC] px-5 py-3.5 text-xs text-[#526066]">
                <span className="font-mono tabular-nums">
                  Page {data.pagination.page.toLocaleString('en-IN')} of{' '}
                  {data.pagination.total_pages.toLocaleString('en-IN')} (
                  {data.pagination.total_filtered.toLocaleString('en-IN')} filtered rows)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={data.pagination.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7EC] bg-white px-3 py-1.5 font-medium text-[#11181C] disabled:cursor-not-allowed disabled:opacity-40 hover:bg-[#F7F9F8]"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span>Previous</span>
                  </button>
                  <button
                    type="button"
                    disabled={data.pagination.page >= data.pagination.total_pages}
                    onClick={() =>
                      setPage((p) => Math.min(data.pagination.total_pages, p + 1))
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7EC] bg-white px-3 py-1.5 font-medium text-[#11181C] disabled:cursor-not-allowed disabled:opacity-40 hover:bg-[#F7F9F8]"
                  >
                    <span>Next</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E4E7EC] bg-[#FAFBFB] text-[#526066]">
                  <th className="px-5 py-3 font-semibold">#</th>
                  <th className="px-4 py-3 font-semibold">Column Name</th>
                  <th className="px-4 py-3 font-semibold">Data Type</th>
                  <th className="px-4 py-3 font-semibold">Unit</th>
                  <th className="px-5 py-3 font-semibold">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC]">
                {(data?.schema ?? []).map((col, idx) => (
                  <tr key={col.name} className="hover:bg-[#F7F9F8]">
                    <td className="px-5 py-2.5 font-mono text-[#526066]">{idx + 1}</td>
                    <td className="px-4 py-2.5 font-mono font-medium text-[#11181C]">
                      {col.name}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[#0F766E]">{col.type}</td>
                    <td className="px-4 py-2.5 text-[#526066]">{col.unit}</td>
                    <td className="px-5 py-2.5 text-[#526066]">{col.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>
    </div>
  );
}
