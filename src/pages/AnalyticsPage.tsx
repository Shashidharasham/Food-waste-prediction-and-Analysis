import { useEffect, useState, type FormEvent } from 'react';
import { Download, Upload } from 'lucide-react';
import PlotlyChart from '../components/PlotlyChart.tsx';
import type { AnalyticsPayload, UploadAnalysisPayload } from '../types/api.ts';

export default function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [uploadResult, setUploadResult] = useState<UploadAnalysisPayload | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/analytics')
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load exploratory analytics.');
        return res.json() as Promise<AnalyticsPayload>;
      })
      .then((payload) => {
        if (active) setData(payload);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load analytics.');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleCsvUpload(e: FormEvent) {
    e.preventDefault();
    if (!selectedFile) return;

    setUploading(true);
    setUploadStatus('Reading CSV and analyzing waste distribution...');
    try {
      const csvText = await selectedFile.text();
      const response = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: selectedFile.name,
          csv: csvText,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.detail || 'CSV analysis failed.');
      }
      setUploadResult(payload as UploadAnalysisPayload);
      setUploadStatus(`Analyzed ${payload.row_count} rows and logged upload #${payload.upload_id} to SQLite.`);
    } catch (err) {
      setUploadStatus(err instanceof Error ? `Error: ${err.message}` : 'Upload error.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#11181C]">
          Exploratory Supply-Chain Trends
        </h1>
        <p className="mt-1 text-sm text-[#526066]">
          Compare Indian upstream post-harvest &amp; cold-chain loss against downstream retail/mandi, household, and hospitality waste across all 20,000 SQLite records.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-[#B91C1C]/30 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      {/* Analytical Drivers Summary */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <article className="rounded-xl border border-[#E4E7EC] bg-white p-5">
          <p className="text-xs font-medium text-[#526066]">Temperature Correlation</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#11181C] tabular-nums">
            {data ? `r = ${data.stats.temp_corr.toFixed(3)}` : '—'}
          </p>
          <p className="mt-1 text-xs text-[#526066]">
            Ambient temperature vs. monthly waste tonnes
          </p>
        </article>

        <article className="rounded-xl border border-[#E4E7EC] bg-white p-5">
          <p className="text-xs font-medium text-[#526066]">Rainfall Correlation</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#11181C] tabular-nums">
            {data ? `r = ${data.stats.precip_corr.toFixed(3)}` : '—'}
          </p>
          <p className="mt-1 text-xs text-[#526066]">
            Monthly rainfall (mm) vs. supply-chain spoilage
          </p>
        </article>

        <article className="rounded-xl border border-[#E4E7EC] bg-white p-5">
          <p className="text-xs font-medium text-[#526066]">Festival &amp; Wedding Surge</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#B91C1C] tabular-nums">
            {data
              ? `${data.stats.holiday_lift_pct >= 0 ? '+' : ''}${data.stats.holiday_lift_pct.toFixed(1)}%`
              : '—'}
          </p>
          <p className="mt-1 text-xs text-[#526066]">
            {data
              ? `Upstream ${data.stats.upstream_share_pct}% · Downstream ${data.stats.downstream_share_pct}%`
              : 'Festival vs. standard baseline'}
          </p>
        </article>
      </section>

      {/* Primary Exploratory Charts */}
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <article className="rounded-xl border border-[#E4E7EC] bg-white p-5">
          <div className="mb-3">
            <h2 className="text-base font-semibold text-[#11181C]">
              Upstream Loss vs. Downstream Waste by Indian Zone
            </h2>
            <p className="text-xs text-[#526066]">
              Post-Harvest &amp; Cold Transit vs. Retail &amp; Mandi, Household, and Hospitality &amp; Weddings
            </p>
          </div>
          {data ? (
            <PlotlyChart
              figure={data.charts.upstream_downstream}
              minHeight={360}
              ariaLabel="Stacked bar chart comparing upstream food loss and downstream food waste across six Indian zones"
            />
          ) : (
            <div className="h-[360px] animate-pulse rounded-lg bg-[#F1F4F3]" />
          )}
        </article>

        <article className="rounded-xl border border-[#E4E7EC] bg-white p-5">
          <div className="mb-3">
            <h2 className="text-base font-semibold text-[#11181C]">
              Seasonal Temperature &amp; Monsoon Rainfall Drivers
            </h2>
            <p className="text-xs text-[#526066]">
              Monthly average waste plotted alongside Indian ambient heat and rainfall (mm)
            </p>
          </div>
          {data ? (
            <PlotlyChart
              figure={data.charts.seasonal_climate}
              minHeight={360}
              ariaLabel="Dual-axis seasonal chart comparing monthly waste, temperature, and rainfall"
            />
          ) : (
            <div className="h-[360px] animate-pulse rounded-lg bg-[#F1F4F3]" />
          )}
        </article>
      </section>

      {/* Festival Spikes & Custom CSV Upload */}
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <article className="rounded-xl border border-[#E4E7EC] bg-white p-5">
          <div className="mb-3">
            <h2 className="text-base font-semibold text-[#11181C]">
              Festival &amp; Wedding Peak Spikes by Stage
            </h2>
            <p className="text-xs text-[#526066]">
              Mean monthly waste during standard periods vs. Indian festival &amp; wedding peaks
            </p>
          </div>
          {data ? (
            <PlotlyChart
              figure={data.charts.holiday_spike}
              minHeight={360}
              ariaLabel="Grouped bar chart comparing standard months and festival peak waste by supply-chain stage"
            />
          ) : (
            <div className="h-[360px] animate-pulse rounded-lg bg-[#F1F4F3]" />
          )}
        </article>

        <article className="rounded-xl border border-[#E4E7EC] bg-white p-5">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#11181C]">
                Analyze Custom Indian CSV Dataset
              </h2>
              <p className="text-xs text-[#526066]">
                Required columns: <code className="font-mono">state</code> (or <code className="font-mono">region</code>),{' '}
                <code className="font-mono">food_category</code>,{' '}
                <code className="font-mono">food_waste_tonnes</code>
              </p>
            </div>
            <a
              href="/api/sample-csv"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] bg-[#F7F9F8] px-3 py-1.5 text-xs font-medium text-[#11181C] hover:bg-[#EDF1F0]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Sample CSV</span>
            </a>
          </div>

          <form onSubmit={handleCsvUpload} className="space-y-3">
            <label className="block">
              <span className="sr-only">Choose CSV file</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                className="block w-full rounded-lg border border-[#E4E7EC] bg-[#F7F9F8] px-3 py-2 text-xs text-[#11181C] file:mr-3 file:rounded-md file:border-0 file:bg-[#0F766E] file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white hover:file:bg-[#115E59]"
              />
            </label>
            <button
              type="submit"
              disabled={!selectedFile || uploading}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{uploading ? 'Analyzing...' : 'Upload & Analyze CSV'}</span>
            </button>
          </form>

          {uploadStatus && (
            <p className="mt-3 text-xs text-[#526066]" role="status">
              {uploadStatus}
            </p>
          )}

          {uploadResult && (
            <div className="mt-4 space-y-3 border-t border-[#E4E7EC] pt-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg bg-[#F7F9F8] p-2.5">
                  <p className="text-[11px] text-[#526066]">Rows</p>
                  <p className="font-mono text-sm font-semibold text-[#11181C]">
                    {uploadResult.row_count}
                  </p>
                </div>
                <div className="rounded-lg bg-[#F7F9F8] p-2.5">
                  <p className="text-[11px] text-[#526066]">Total Waste</p>
                  <p className="font-mono text-sm font-semibold text-[#11181C]">
                    {uploadResult.total_waste_tonnes.toLocaleString('en-IN')} t
                  </p>
                </div>
                <div className="rounded-lg bg-[#F7F9F8] p-2.5">
                  <p className="text-[11px] text-[#526066]">Loss (INR)</p>
                  <p className="font-mono text-sm font-semibold text-[#11181C]">
                    ₹{(uploadResult.total_economic_loss_inr / 1e5).toFixed(1)} L
                  </p>
                </div>
                <div className="rounded-lg bg-[#F7F9F8] p-2.5">
                  <p className="text-[11px] text-[#526066]">Top State</p>
                  <p className="truncate text-xs font-semibold text-[#11181C]">
                    {uploadResult.top_region}
                  </p>
                </div>
              </div>
              <PlotlyChart
                figure={uploadResult.chart}
                minHeight={270}
                ariaLabel="Uploaded dataset waste breakdown by food category"
              />
            </div>
          )}
        </article>
      </section>
    </div>
  );
}
