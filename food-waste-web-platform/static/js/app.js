/* Lightweight vanilla JS for Plotly rendering, live predict, simulator sliders, and CSV upload */

(function () {
  "use strict";

  const PLOTLY_CONFIG = { responsive: true, displayModeBar: false };

  function renderEmbeddedPlot(scriptId, containerId) {
    const scriptEl = document.getElementById(scriptId);
    const targetEl = document.getElementById(containerId);
    if (!scriptEl || !targetEl || typeof Plotly === "undefined") {
      return;
    }
    try {
      const fig = JSON.parse(scriptEl.textContent || "{}");
      if (fig.data) {
        Plotly.newPlot(targetEl, fig.data, fig.layout || {}, PLOTLY_CONFIG);
      }
    } catch (err) {
      console.error("Failed to render Plotly chart:", containerId, err);
    }
  }

  function formatNumber(val, decimals) {
    return Number(val).toLocaleString(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }

  function initStaticCharts() {
    renderEmbeddedPlot("regional-chart-data", "regional-waste-chart");
    renderEmbeddedPlot("category-chart-data", "category-loss-chart");
    renderEmbeddedPlot("upstream-chart-data", "upstream-downstream-chart");
    renderEmbeddedPlot("climate-chart-data", "seasonal-climate-chart");
    renderEmbeddedPlot("holiday-chart-data", "holiday-spike-chart");
    renderEmbeddedPlot("initial-sim-chart", "simulator-chart");
  }

  function initPredictForm() {
    const form = document.getElementById("predict-form");
    if (!form) return;

    const statusEl = document.getElementById("predict-status");
    const outWaste = document.getElementById("out-waste");
    const outUsd = document.getElementById("out-usd");
    const outCo2 = document.getElementById("out-co2");
    const outMeta = document.getElementById("out-meta");
    const shapContainer = document.getElementById("shap-chart");

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      statusEl.textContent = "Running ML pipeline and computing SHAP values...";

      const formData = new FormData(form);
      const payload = {
        region: String(formData.get("region")),
        urban_tier: String(formData.get("urban_tier")),
        food_category: String(formData.get("food_category")),
        supply_chain_stage: String(formData.get("supply_chain_stage")),
        year: Number(formData.get("year")),
        month: Number(formData.get("month")),
        cold_storage_capacity_mt: Number(formData.get("cold_storage_capacity_mt")),
        avg_temp_c: Number(formData.get("avg_temp_c")),
        precipitation_mm: Number(formData.get("precipitation_mm")),
        holiday_peak: Number(formData.get("holiday_peak")),
        prev_month_waste: Number(formData.get("prev_month_waste")),
      };

      try {
        const response = await fetch("/api/predict", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.detail || "Prediction validation failed.");
        }

        outWaste.textContent = formatNumber(data.predicted_waste_tonnes, 2) + " t";
        outUsd.textContent = "₹" + formatNumber(data.predicted_economic_loss_inr / 1e5, 1) + " L";
        outCo2.textContent = formatNumber(data.predicted_co2_tonnes, 2) + " t";
        outMeta.textContent =
          "Logged as SQLite record #" +
          data.record_id +
          " (" +
          data.model_name +
          " · Cold-storage deficit ratio: " +
          (data.cold_storage_deficit_ratio * 100).toFixed(1) +
          "%)";

        if (shapContainer && data.shap_chart && typeof Plotly !== "undefined") {
          Plotly.newPlot(
            shapContainer,
            data.shap_chart.data,
            data.shap_chart.layout || {},
            PLOTLY_CONFIG
          );
        }
        statusEl.textContent = "Prediction completed and persisted to SQLite.";
      } catch (error) {
        statusEl.textContent = "Error: " + error.message;
      }
    });
  }

  function initSimulator() {
    const form = document.getElementById("simulator-form");
    if (!form) return;

    const coldSlider = document.getElementById("cold-slider");
    const redistSlider = document.getElementById("redist-slider");
    const coldVal = document.getElementById("cold-slider-val");
    const redistVal = document.getElementById("redist-slider-val");
    const regionSelect = document.getElementById("sim-region");
    const catSelect = document.getElementById("sim-category");
    const nameInput = document.getElementById("scenario-name");
    const saveBtn = document.getElementById("save-scenario-btn");
    const statusEl = document.getElementById("sim-status");
    const chartEl = document.getElementById("simulator-chart");

    async function runSimulation(saveScenario) {
      coldVal.textContent = coldSlider.value + "%";
      redistVal.textContent = redistSlider.value + "%";

      const payload = {
        cold_storage_expansion_pct: Number(coldSlider.value),
        surplus_redistribution_pct: Number(redistSlider.value),
        region_filter: regionSelect.value,
        category_filter: catSelect.value,
        save_scenario: Boolean(saveScenario),
        scenario_name: nameInput.value || null,
      };

      try {
        const res = await fetch("/api/simulate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.detail || "Simulation failed.");
        }

        document.getElementById("sim-saved-tonnes").textContent =
          formatNumber(data.food_saved_tonnes, 1) + " t";
        document.getElementById("sim-reduction-pct").textContent =
          formatNumber(data.reduction_pct, 1) + "% reduction";
        const savedInrEl = document.getElementById("sim-saved-inr");
        if (savedInrEl) {
          savedInrEl.textContent = "₹" + formatNumber(data.economic_saved_inr / 1e7, 1) + " Cr";
        }
        document.getElementById("sim-saved-co2").textContent =
          formatNumber(data.co2_saved_tonnes, 1) + " t";

        if (chartEl && data.comparison_chart && typeof Plotly !== "undefined") {
          Plotly.react(
            chartEl,
            data.comparison_chart.data,
            data.comparison_chart.layout || {},
            PLOTLY_CONFIG
          );
        }

        statusEl.textContent = saveScenario
          ? "Scenario saved to SQLite (ID #" + data.saved_scenario_id + ")."
          : "";
      } catch (error) {
        statusEl.textContent = "Error: " + error.message;
      }
    }

    coldSlider.addEventListener("input", () => runSimulation(false));
    redistSlider.addEventListener("input", () => runSimulation(false));
    regionSelect.addEventListener("change", () => runSimulation(false));
    catSelect.addEventListener("change", () => runSimulation(false));
    saveBtn.addEventListener("click", () => runSimulation(true));
  }

  function initCsvUpload() {
    const form = document.getElementById("csv-upload-form");
    if (!form) return;

    const fileInput = document.getElementById("csv-file-input");
    const statusEl = document.getElementById("upload-status");
    const summaryEl = document.getElementById("upload-summary");
    const chartEl = document.getElementById("upload-chart");

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      if (!fileInput.files || !fileInput.files.length) return;

      statusEl.textContent = "Uploading and analyzing CSV...";
      const body = new FormData();
      body.append("file", fileInput.files[0]);

      try {
        const res = await fetch("/api/upload", { method: "POST", body });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.detail || "Upload failed.");
        }

        summaryEl.classList.remove("hidden");
        summaryEl.textContent =
          data.filename +
          " (" +
          data.row_count +
          " rows) — Waste: " +
          formatNumber(data.total_waste_tonnes, 1) +
          " t · Economic Loss: ₹" +
          formatNumber(data.total_economic_loss_inr, 0) +
          " · Top Region: " +
          data.top_region +
          " · Top Category: " +
          data.top_category;

        if (chartEl && data.chart && typeof Plotly !== "undefined") {
          Plotly.newPlot(chartEl, data.chart.data, data.chart.layout || {}, PLOTLY_CONFIG);
        }
        statusEl.textContent = "Upload analyzed and logged to SQLite.";
      } catch (error) {
        statusEl.textContent = "Error: " + error.message;
      }
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    initStaticCharts();
    initPredictForm();
    initSimulator();
    initCsvUpload();
  });
})();
