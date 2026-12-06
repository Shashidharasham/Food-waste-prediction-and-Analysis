import { useEffect, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { INDIAN_STATES } from '../ml/constants.ts';
import type { PredictionHistoryRow } from '../types/api.ts';

export default function HistoryPage() {
  const [stateFilter, setStateFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [records, setRecords] = useState<PredictionHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams({ state: stateFilter, q: search });

    fetch(`/api/history?${params.toString()}`)
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load prediction history.');
        return res.json() as Promise<{ records: PredictionHistoryRow[] }>;
      })
      .then((payload) => {
        if (active) {
          setRecords(payload.records ?? []);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load history.');
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [stateFilter, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#11181C]">
            Prediction History Log
          </h1>
          <p className="mt-1 text-sm text-[#526066]">
            Audit log of all live Indian state ML predictions persisted in SQLite with one-click CSV export.
          </p>
        </div>

        <a
          href="/api/export"
          className="inline-flex items-center gap-2 self-start rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#115E59] sm:self-auto"
        >
          <Download className="h-4 w-4" />
          <span>Download CSV</span>
        </a>
      </div>

      {error && (
        <div className="rounded-xl border border-[#B91C1C]/30 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      <article className="rounded-xl border border-[#E4E7EC] bg-white p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative max-w-xs flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#526066]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search state, category, stage, model..."
              aria-label="Search prediction history"
              className="w-full rounded-lg border border-[#E4E7EC] bg-white py-2 pl-9 pr-3 text-xs text-[#11181C] placeholder:text-[#526066]/70 focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-[#526066]">
            <span>State</span>
            <select
              aria-label="Filter prediction history by Indian state"
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value)}
              className="rounded-lg border border-[#E4E7EC] bg-white px-3 py-2 text-xs font-medium text-[#11181C]"
            >
              <option value="All">All 28 States</option>
              {INDIAN_STATES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E4E7EC] text-xs font-semibold text-[#526066]">
                <th className="py-2.5 pr-3">ID</th>
                <th className="px-3 py-2.5">Timestamp (UTC)</th>
                <th className="px-3 py-2.5">State / Zone</th>
                <th className="px-3 py-2.5">Category</th>
                <th className="px-3 py-2.5">Stage</th>
                <th className="px-3 py-2.5 text-right">Handled (t)</th>
                <th className="px-3 py-2.5 text-right">Waste (t)</th>
                <th className="px-3 py-2.5 text-right">Loss (INR)</th>
                <th className="px-3 py-2.5 text-right">CO₂e (t)</th>
                <th className="py-2.5 pl-3">Model</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E7EC]">
              {loading ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-xs text-[#526066]">
                    Loading SQLite prediction log...
                  </td>
                </tr>
              ) : records.length > 0 ? (
                records.map((rec) => (
                  <tr key={rec.id} className="hover:bg-[#F7F9F8]">
                    <td className="py-3 pr-3 font-mono text-xs text-[#526066]">
                      #{rec.id}
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-[#526066]">
                      {rec.created_at}
                    </td>
                    <td className="px-3 py-3 text-xs">
                      <span className="font-medium text-[#11181C]">{rec.state}</span>
                      <span className="ml-1.5 text-[#526066]">({rec.region})</span>
                    </td>
                    <td className="px-3 py-3 text-xs text-[#11181C]">
                      {rec.food_category}
                    </td>
                    <td className="px-3 py-3 text-xs text-[#526066]">
                      {rec.supply_chain_stage}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-[#526066]">
                      {rec.total_food_handled_tonnes.toLocaleString('en-IN', {
                        minimumFractionDigits: 0,
                        maximumFractionDigits: 0,
                      })}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs font-semibold tabular-nums text-[#11181C]">
                      {rec.predicted_waste_tonnes.toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-[#11181C]">
                      ₹{rec.predicted_economic_loss_inr_lakhs.toLocaleString('en-IN', {
                        minimumFractionDigits: 1,
                        maximumFractionDigits: 1,
                      })}{' '}
                      L
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-[#11181C]">
                      {rec.predicted_co2_tonnes.toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </td>
                    <td className="py-3 pl-3 font-mono text-xs text-[#526066]">
                      {rec.model_name}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-xs text-[#526066]">
                    No logged predictions match the current filter.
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
