import {
  FoodWasteRecord,
  PlotlyFigureJson,
  ShapContribution,
  StageSimulationBreakdown,
} from './constants.ts';

const BASE_LAYOUT = {
  paper_bgcolor: '#FFFFFF',
  plot_bgcolor: '#FFFFFF',
  font: {
    family: 'DM Sans, system-ui, sans-serif',
    color: '#11181C',
    size: 12,
  },
  margin: { l: 64, r: 24, t: 28, b: 84 },
};

function roundTo(v: number, decimals = 1): number {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}

export function buildRegionalOverviewChart(rows: FoodWasteRecord[]): PlotlyFigureJson {
  const byState = new Map<string, { waste: number; co2: number }>();
  for (const r of rows) {
    const cur = byState.get(r.state) ?? { waste: 0, co2: 0 };
    cur.waste += r.food_waste_tonnes;
    cur.co2 += r.co2_equivalent_tonnes;
    byState.set(r.state, cur);
  }
  const sorted = Array.from(byState.entries())
    .sort((a, b) => b[1].waste - a[1].waste)
    .slice(0, 10);

  return {
    data: [
      {
        type: 'bar',
        name: 'Food Waste (Tonnes)',
        x: sorted.map(([s]) => s),
        y: sorted.map(([, v]) => roundTo(v.waste, 1)),
        marker: { color: '#0F766E' },
        hovertemplate: '%{x}<br>Waste: %{y:,.1f} t<extra></extra>',
      },
      {
        type: 'bar',
        name: 'CO₂ Equivalent (Tonnes)',
        x: sorted.map(([s]) => s),
        y: sorted.map(([, v]) => roundTo(v.co2, 1)),
        marker: { color: '#C2590A' },
        hovertemplate: '%{x}<br>CO₂e: %{y:,.1f} t<extra></extra>',
      },
    ],
    layout: {
      ...BASE_LAYOUT,
      barmode: 'group',
      margin: { l: 64, r: 24, t: 28, b: 90 },
      legend: { orientation: 'h', y: 1.15, x: 0 },
      xaxis: { showgrid: false, tickangle: -18, automargin: true },
      yaxis: { gridcolor: '#E4E7EC', title: { text: 'Tonnes' } },
      height: 365,
    },
  };
}

export function buildCategoryLossChart(rows: FoodWasteRecord[]): PlotlyFigureJson {
  const byCat = new Map<string, number>();
  for (const r of rows) {
    byCat.set(r.food_category, (byCat.get(r.food_category) ?? 0) + r.economic_loss_inr_lakhs);
  }
  const sorted = Array.from(byCat.entries()).sort((a, b) => a[1] - b[1]);

  return {
    data: [
      {
        type: 'bar',
        orientation: 'h',
        x: sorted.map(([, v]) => roundTo(v / 100, 1)), // ₹ Lakhs -> ₹ Crores
        y: sorted.map(([c]) => c),
        marker: { color: '#1D4ED8' },
        hovertemplate: '%{y}<br>Economic Loss: ₹%{x:,.1f} Cr<extra></extra>',
      },
    ],
    layout: {
      ...BASE_LAYOUT,
      margin: { l: 165, r: 24, t: 20, b: 52 },
      xaxis: {
        gridcolor: '#E4E7EC',
        title: { text: 'Economic Loss (₹ Crores)' },
      },
      yaxis: { showgrid: false },
      height: 365,
    },
  };
}

export function buildUpstreamDownstreamChart(rows: FoodWasteRecord[]): PlotlyFigureJson {
  const byRegion = new Map<string, { upstream: number; downstream: number }>();
  for (const r of rows) {
    const cur = byRegion.get(r.region) ?? { upstream: 0, downstream: 0 };
    if (r.waste_type === 'Upstream Food Loss') {
      cur.upstream += r.food_waste_tonnes;
    } else {
      cur.downstream += r.food_waste_tonnes;
    }
    byRegion.set(r.region, cur);
  }
  const sorted = Array.from(byRegion.entries()).sort(
    (a, b) => b[1].upstream + b[1].downstream - (a[1].upstream + a[1].downstream)
  );

  return {
    data: [
      {
        type: 'bar',
        name: 'Upstream Loss (Post-Harvest & Cold Transit)',
        x: sorted.map(([r]) => r),
        y: sorted.map(([, v]) => roundTo(v.upstream, 1)),
        marker: { color: '#0F766E' },
      },
      {
        type: 'bar',
        name: 'Downstream Waste (Retail/Mandi, Household, Hospitality)',
        x: sorted.map(([r]) => r),
        y: sorted.map(([, v]) => roundTo(v.downstream, 1)),
        marker: { color: '#D97706' },
      },
    ],
    layout: {
      ...BASE_LAYOUT,
      barmode: 'stack',
      margin: { l: 64, r: 24, t: 28, b: 64 },
      legend: { orientation: 'h', y: 1.15, x: 0 },
      xaxis: { showgrid: false, automargin: true },
      yaxis: { gridcolor: '#E4E7EC', title: { text: 'Cumulative Tonnes' } },
      height: 360,
    },
  };
}

export function buildSeasonalClimateChart(rows: FoodWasteRecord[]): PlotlyFigureJson {
  const buckets = Array.from({ length: 12 }, () => ({
    waste: 0,
    temp: 0,
    rain: 0,
    count: 0,
  }));

  for (const r of rows) {
    const b = buckets[r.month - 1];
    if (!b) continue;
    b.waste += r.food_waste_tonnes;
    b.temp += r.avg_temp_c;
    b.rain += r.rainfall_mm;
    b.count++;
  }

  const labels = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];

  return {
    data: [
      {
        type: 'bar',
        name: 'Avg Monthly Waste (t)',
        x: labels,
        y: buckets.map((b) => roundTo(b.waste / Math.max(b.count, 1), 1)),
        marker: { color: '#0F766E', opacity: 0.78 },
        yaxis: 'y',
      },
      {
        type: 'scatter',
        mode: 'lines+markers',
        name: 'Avg Temperature (°C)',
        x: labels,
        y: buckets.map((b) => roundTo(b.temp / Math.max(b.count, 1), 1)),
        line: { color: '#B91C1C', width: 2.5 },
        yaxis: 'y2',
      },
      {
        type: 'scatter',
        mode: 'lines+markers',
        name: 'Rainfall (mm / 10)',
        x: labels,
        y: buckets.map((b) => roundTo(b.rain / Math.max(b.count, 1) / 10.0, 1)),
        line: { color: '#1D4ED8', width: 2, dash: 'dot' },
        yaxis: 'y2',
      },
    ],
    layout: {
      ...BASE_LAYOUT,
      margin: { l: 56, r: 58, t: 28, b: 48 },
      legend: { orientation: 'h', y: 1.16, x: 0 },
      xaxis: { showgrid: false },
      yaxis: { gridcolor: '#E4E7EC', title: { text: 'Avg Waste (t)' } },
      yaxis2: {
        title: { text: 'Temp (°C) / Scaled Rain' },
        overlaying: 'y',
        side: 'right',
        showgrid: false,
        tickformat: '.1f',
      },
      height: 360,
    },
  };
}

export function buildHolidaySpikeChart(rows: FoodWasteRecord[]): PlotlyFigureJson {
  const byStage = new Map<
    string,
    { normSum: number; normCnt: number; holSum: number; holCnt: number }
  >();
  for (const r of rows) {
    const cur = byStage.get(r.supply_chain_stage) ?? {
      normSum: 0,
      normCnt: 0,
      holSum: 0,
      holCnt: 0,
    };
    if (r.festival_wedding_peak === 1) {
      cur.holSum += r.food_waste_tonnes;
      cur.holCnt++;
    } else {
      cur.normSum += r.food_waste_tonnes;
      cur.normCnt++;
    }
    byStage.set(r.supply_chain_stage, cur);
  }
  const stages = Array.from(byStage.keys());

  return {
    data: [
      {
        type: 'bar',
        name: 'Standard Month',
        x: stages,
        y: stages.map((s) => {
          const v = byStage.get(s)!;
          return roundTo(v.normSum / Math.max(v.normCnt, 1), 1);
        }),
        marker: { color: '#64748B' },
      },
      {
        type: 'bar',
        name: 'Festival & Wedding Peak',
        x: stages,
        y: stages.map((s) => {
          const v = byStage.get(s)!;
          return roundTo(v.holSum / Math.max(v.holCnt, 1), 1);
        }),
        marker: { color: '#B91C1C' },
      },
    ],
    layout: {
      ...BASE_LAYOUT,
      barmode: 'group',
      margin: { l: 92, r: 24, t: 28, b: 86 },
      legend: { orientation: 'h', y: 1.14, x: 0 },
      xaxis: { showgrid: false, tickangle: -14, automargin: true },
      yaxis: { gridcolor: '#E4E7EC', title: { text: 'Mean Monthly Waste (t)' } },
      height: 360,
    },
  };
}

export function buildShapBarChart(
  contributions: ShapContribution[]
): PlotlyFigureJson {
  const ordered = [...contributions].reverse();
  return {
    data: [
      {
        type: 'bar',
        orientation: 'h',
        x: ordered.map((item) => item.shap_value),
        y: ordered.map((item) => item.feature),
        marker: {
          color: ordered.map((item) =>
            item.shap_value >= 0 ? '#B91C1C' : '#15803D'
          ),
        },
        hovertemplate: '%{y}<br>SHAP Impact: %{x:+.2f} tonnes<extra></extra>',
      },
    ],
    layout: {
      ...BASE_LAYOUT,
      margin: { l: 215, r: 24, t: 18, b: 48 },
      xaxis: {
        gridcolor: '#E4E7EC',
        zeroline: true,
        zerolinecolor: '#11181C',
        title: { text: 'SHAP Impact on Predicted Waste (Tonnes)' },
      },
      yaxis: { showgrid: false },
      height: 340,
    },
  };
}

export function buildSimulationChart(
  breakdown: StageSimulationBreakdown[]
): PlotlyFigureJson {
  return {
    data: [
      {
        type: 'bar',
        name: 'Baseline Annual Waste',
        x: breakdown.map((b) => b.stage),
        y: breakdown.map((b) => b.baseline_tonnes),
        marker: { color: '#64748B' },
        hovertemplate: '%{x}<br>Baseline: %{y:,.1f} t<extra></extra>',
      },
      {
        type: 'bar',
        name: 'Post-Intervention Projected',
        x: breakdown.map((b) => b.stage),
        y: breakdown.map((b) => b.projected_tonnes),
        marker: { color: '#15803D' },
        hovertemplate: '%{x}<br>Projected: %{y:,.1f} t<extra></extra>',
      },
    ],
    layout: {
      ...BASE_LAYOUT,
      barmode: 'group',
      margin: { l: 96, r: 24, t: 28, b: 92 },
      legend: { orientation: 'h', y: 1.14, x: 0 },
      xaxis: { showgrid: false, tickangle: -14, automargin: true },
      yaxis: { gridcolor: '#E4E7EC', title: { text: 'Annual Tonnes' } },
      height: 370,
    },
  };
}

export function buildUploadedSummaryChart(
  byCategory: Array<{ food_category: string; waste_tonnes: number }>
): PlotlyFigureJson {
  return {
    data: [
      {
        type: 'bar',
        x: byCategory.map((c) => c.food_category),
        y: byCategory.map((c) => c.waste_tonnes),
        marker: { color: '#0F766E' },
        hovertemplate: '%{x}<br>Uploaded Waste: %{y:,.1f} t<extra></extra>',
      },
    ],
    layout: {
      ...BASE_LAYOUT,
      xaxis: { showgrid: false, tickangle: -16, automargin: true },
      yaxis: { gridcolor: '#E4E7EC', title: { text: 'Uploaded Waste (Tonnes)' } },
      height: 290,
    },
  };
}
