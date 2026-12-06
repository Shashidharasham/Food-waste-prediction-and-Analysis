# Food Waste Prediction & Analysis Platform

A Python-first machine learning web platform for forecasting regional food waste, analyzing upstream loss vs. downstream waste, explaining predictions with SHAP, simulating cold-storage and redistribution interventions, and persisting predictions to SQLite.

## Quickstart Commands

```bash
cd food-waste-web-platform

# 1. Create and activate a Python virtual environment
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate

# 2. Install Python dependencies
pip install -r requirements.txt

# 3. Generate the 10,080-row dataset and train/benchmark all ML models + SHAP
python -m ml.train_models

# 4. Run the pytest verification suite
pytest -v

# 5. Start the FastAPI web server
uvicorn app.main:app --reload
```

Open `http://127.0.0.1:8000` in your browser.
