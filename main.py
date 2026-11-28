
import os
from pathlib import Path

import numpy as np
import pandas as pd
import joblib
import tensorflow as tf

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field


# ==========================================
# 1. PROJECT CONFIGURATION
# ==========================================

BASE_DIR = Path(__file__).resolve().parent

MODEL_PATH = BASE_DIR / "lstm_model.keras"
SCALER_PATH = BASE_DIR / "scaler.pkl"
DATA_PATH = BASE_DIR / "daily_data.csv"
STATIC_DIR = BASE_DIR / "static"

TARGET_COL = "Global_active_power"
FREQUENCY = "Hourly"


# ==========================================
# 2. LOAD MODEL AND SCALER
# ==========================================

if not MODEL_PATH.exists():
    raise FileNotFoundError(f"Model not found: {MODEL_PATH}")

if not SCALER_PATH.exists():
    raise FileNotFoundError(f"Scaler not found: {SCALER_PATH}")

model = tf.keras.models.load_model(MODEL_PATH)
scaler = joblib.load(SCALER_PATH)

WINDOW_SIZE = int(model.input_shape[1])
FEATURE_COUNT = int(model.input_shape[2])

if FEATURE_COUNT != 1:
    raise ValueError(
        "This API expects a univariate LSTM model "
        "with exactly 1 input feature."
    )

if getattr(scaler, "n_features_in_", 1) != 1:
    raise ValueError(
        "Scaler must be fitted on Global_active_power only."
    )

print("Model Loaded Successfully!")
print("Scaler Loaded Successfully!")
print("Model Input Shape:", model.input_shape)
print("Window Size:", WINDOW_SIZE)


# ==========================================
# 3. LOAD HISTORICAL DATA
# ==========================================

def load_history():

    if not DATA_PATH.exists():
        raise FileNotFoundError(
            f"Dataset not found: {DATA_PATH}"
        )

    df = pd.read_csv(DATA_PATH)

    # Detect datetime column
    date_candidates = [
        "Datetime", "datetime", "DateTime",
        "Date", "date", "Time", "time",
        "Unnamed: 0"
    ]

    date_col = next(
        (col for col in date_candidates if col in df.columns),
        None
    )

    if date_col is None:
        raise ValueError(
            "Datetime column not found in daily_data.csv"
        )

    df[date_col] = pd.to_datetime(
        df[date_col],
        errors="coerce"
    )

    df = df.dropna(subset=[date_col])
    df = df.set_index(date_col).sort_index()

    # Detect target column
    target_candidates = [
        TARGET_COL,
        "global_active_power",
        "global active power",
        "Global Active Power"
    ]

    target_col = next(
        (col for col in target_candidates if col in df.columns),
        None
    )

    if target_col is None:
        raise ValueError(
            f"Target column not found. "
            f"Available columns: {df.columns.tolist()}"
        )

    # Convert target to numeric
    series = pd.to_numeric(
        df[target_col],
        errors="coerce"
    )

    series = series.groupby(level=0).mean()
    series = series.sort_index()

    # Ensure continuous hourly timestamps
    full_index = pd.date_range(
        start=series.index.min(),
        end=series.index.max(),
        freq="h"
    )

    series = series.reindex(full_index)
    series = series.interpolate(method="time")

    series = series.dropna()

    if len(series) <= WINDOW_SIZE:
        raise ValueError(
            "Not enough historical records for forecasting."
        )

    # Check hourly frequency
    differences = series.index.to_series().diff().dropna()

    if not differences.eq(pd.Timedelta(hours=1)).all():
        raise ValueError(
            "Dataset contains missing or irregular hourly timestamps."
        )

    return series, target_col


history, detected_target = load_history()

print("Historical Dataset Loaded Successfully!")
print("Total Records:", len(history))
print("Target Column:", detected_target)
print("Frequency:", FREQUENCY)
print("Last Date:", history.index[-1])


# ==========================================
# 4. CREATE FASTAPI APP
# ==========================================

app = FastAPI(
    title="Household Electric Power Forecasting",
    description="Hourly LSTM Based Electricity Consumption Forecast",
    version="2.0.0"
)

if STATIC_DIR.exists():
    app.mount(
        "/static",
        StaticFiles(directory=STATIC_DIR),
        name="static"
    )


# ==========================================
# 5. HOME ROUTE
# ==========================================

@app.get("/")
def home():

    index_file = STATIC_DIR / "index.html"

    if index_file.exists():
        return FileResponse(index_file)

    return {
        "message": "Hourly Electricity Forecasting API Running",
        "docs": "/docs"
    }


# ==========================================
# 6. HEALTH CHECK
# ==========================================

@app.get("/health")
def health():

    return {
        "status": "healthy",
        "model_loaded": True,
        "scaler_loaded": True,
        "window_size": WINDOW_SIZE,
        "target_column": detected_target,
        "frequency": FREQUENCY
    }


# ==========================================
# 7. DASHBOARD API
# ==========================================

@app.get("/api/dashboard")
def dashboard():

    # Last 30 days = 720 hours
    recent = history.tail(720)

    return {
        "target": detected_target,
        "frequency": FREQUENCY,
        "window_size": WINDOW_SIZE,
        "total_records": int(len(history)),

        "last_date": history.index[-1].strftime(
            "%Y-%m-%d %H:%M:%S"
        ),

        "last_value": float(history.iloc[-1]),

        "history_dates": [
            date.strftime("%Y-%m-%d %H:%M:%S")
            for date in recent.index
        ],

        "history_values": [
            float(value)
            for value in recent.values
        ]
    }


# ==========================================
# 8. FORECAST REQUEST
# ==========================================

class ForecastRequest(BaseModel):

    hours: int = Field(
        default=24,
        ge=1,
        le=8760
    )


# ==========================================
# 9. RECURSIVE HOURLY FORECASTING
# ==========================================

@app.post("/api/forecast")
def forecast(request: ForecastRequest):

    try:

        # Last observations
        last_values = history.tail(
            WINDOW_SIZE
        ).to_numpy(dtype=np.float32)

        # Scale historical values
        scaled_values = scaler.transform(
            last_values.reshape(-1, 1)
        )

        current_window = scaled_values.reshape(
            1,
            WINDOW_SIZE,
            1
        ).astype(np.float32)

        predictions_scaled = []

        # Recursive prediction
        for _ in range(request.hours):

            prediction = model.predict(
                current_window,
                verbose=0
            )

            next_value = float(
                np.asarray(prediction).reshape(-1)[0]
            )

            predictions_scaled.append(next_value)

            next_input = np.array(
                [[[next_value]]],
                dtype=np.float32
            )

            current_window = np.concatenate(
                [
                    current_window[:, 1:, :],
                    next_input
                ],
                axis=1
            )

        # Inverse scaling
        predictions = scaler.inverse_transform(
            np.array(predictions_scaled).reshape(-1, 1)
        ).flatten()

        if not np.isfinite(predictions).all():
            raise ValueError(
                "Model generated invalid predictions."
            )

        # Future hourly timestamps
        last_date = pd.Timestamp(history.index[-1])

        future_dates = [
            (
                last_date + pd.Timedelta(hours=i)
            ).strftime("%Y-%m-%d %H:%M:%S")
            for i in range(1, request.hours + 1)
        ]

        return {
            "forecast_dates": future_dates,

            "predictions": [
                float(value) for value in predictions
            ],

            "hours": request.hours,

            "last_date": last_date.strftime(
                "%Y-%m-%d %H:%M:%S"
            ),

            "last_actual_value": float(history.iloc[-1]),

            "forecast_method": "Recursive",
            "frequency": FREQUENCY
        }

    except Exception as error:

        raise HTTPException(
            status_code=500,
            detail=str(error)
        )


# ==========================================
# 10. RUN SERVER
# ==========================================

if __name__ == "__main__":

    import uvicorn

    port = int(os.getenv("PORT", "8000"))

    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=port,
        reload=False
    )
