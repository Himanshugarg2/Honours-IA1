# ===============================
# backend/main.py
# Delhi PM2.5 Prediction API (Aligned with Synthetic Training)
# ===============================

import os
import numpy as np
from fastapi import FastAPI
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware
import joblib
import tensorflow as tf
from tensorflow.keras.models import Model
from tensorflow.keras.layers import Input, Conv1D, Bidirectional, LSTM, Dense
from tensorflow.keras.optimizers import Adam
from statsmodels.tsa.seasonal import STL

# -----------------------
# CONFIG
# -----------------------
TIMESTEPS = 7
FEATURES = 4
MODEL_PATH = "model_weights.weights.h5"  # trained model weights
SCALER_PATH = "scaler.pkl"               # saved MinMaxScaler

# -----------------------
# FastAPI setup
# -----------------------
app = FastAPI(title="Delhi PM2.5 Prediction API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# -----------------------
# Load Scaler
# -----------------------
scaler = None
if os.path.exists(SCALER_PATH):
    try:
        scaler = joblib.load(SCALER_PATH)
        print(f"✅ Scaler loaded: {SCALER_PATH}")
    except Exception as e:
        print(f"⚠️ Failed loading scaler: {e}")

# -----------------------
# Custom Attention Layer
# -----------------------
class AttentionLayer(tf.keras.layers.Layer):
    def __init__(self, **kwargs):
        super(AttentionLayer, self).__init__(**kwargs)
        self.score_dense = Dense(1, activation="tanh")

    def call(self, inputs, **kwargs):
        score = self.score_dense(inputs)
        attention_weights = tf.nn.softmax(score, axis=1)
        weighted = inputs * attention_weights
        context = tf.reduce_sum(weighted, axis=1)
        return context

    def get_config(self):
        return super(AttentionLayer, self).get_config()

# -----------------------
# Model Architecture (same as training)
# -----------------------
def build_model(timesteps, features):
    inputs = Input(shape=(timesteps, features))
    x = Conv1D(64, kernel_size=3, activation="relu", padding="same")(inputs)
    x = Bidirectional(LSTM(64, return_sequences=True))(x)
    x = AttentionLayer()(x)
    x = Dense(64, activation="relu")(x)
    outputs = Dense(1)(x)
    model = Model(inputs, outputs)
    model.compile(optimizer=Adam(0.001), loss="mse", metrics=["mae"])
    return model

# -----------------------
# Load Model Weights
# -----------------------
model = None
try:
    model = build_model(TIMESTEPS, FEATURES)
    if os.path.exists(MODEL_PATH):
        model.load_weights(MODEL_PATH)
        print(f"✅ Model weights loaded from {MODEL_PATH}")
    else:
        print(f"⚠️ Model file not found: {MODEL_PATH}")
except Exception as e:
    print(f"⚠️ Model build failed: {e}")
    model = None

# -----------------------
# Helper: Compute STL decomposition for input
# -----------------------
def compute_stl_for_last_n(pm_series, n_days, period=365):
    arr = np.array(pm_series, dtype=float)
    if len(arr) < 3:
        arr = np.tile(arr, 3)

    if len(arr) < period:
        reps = int(np.ceil(period / len(arr)))
        long = np.tile(arr, reps)[:period]
    else:
        long = arr[-period:]

    try:
        stl = STL(long, period=period, robust=True)
        res = stl.fit()
        return res.trend[-n_days:], res.seasonal[-n_days:], res.resid[-n_days:]
    except Exception:
        trend = np.convolve(long, np.ones(7) / 7, mode="same")
        return trend[-n_days:], np.zeros(n_days), (long - trend)[-n_days:]

# -----------------------
# Request Schema
# -----------------------
class PMData(BaseModel):
    pm25: list[float]

# -----------------------
# Root Route
# -----------------------
@app.get("/")
def read_root():
    return {"status": "ok", "info": "Delhi PM2.5 Prediction API running correctly."}

# -----------------------
# Prediction Endpoint
# -----------------------
@app.post("/predict")
def predict(data: PMData):
    try:
        pm = np.array(data.pm25, dtype=float)
        if pm.size == 0:
            return {"error": "Empty pm25 list provided."}

        # Pad or trim to 7 timesteps
        if pm.size < TIMESTEPS:
            pm_padded = np.concatenate([np.full(TIMESTEPS - pm.size, pm[0]), pm])
        else:
            pm_padded = pm[-TIMESTEPS:]

        # Compute STL decomposition
        trend_last, seasonal_last, resid_last = compute_stl_for_last_n(pm, TIMESTEPS)

        # Combine into input matrix
        X_mat = np.column_stack([pm_padded, trend_last, seasonal_last, resid_last])

        # Apply scaler
        if scaler is not None:
            flat_scaled = scaler.transform(X_mat)
            X_scaled = flat_scaled.reshape(1, TIMESTEPS, FEATURES)
        else:
            X_scaled = X_mat.reshape(1, TIMESTEPS, FEATURES)

        # Predict
        if model is None:
            return {"predicted_pm25": None, "warning": "Model not loaded on server."}

        pred_scaled = model.predict(X_scaled)
        pred_scaled_val = float(pred_scaled[0][0])

        # Inverse transform using scaler min/max
        pm25_min = scaler.data_min_[0]
        pm25_max = scaler.data_max_[0]
        pred_actual = pred_scaled_val * (pm25_max - pm25_min) + pm25_min

        pred_actual = round(pred_actual, 1)
        print(f"Prediction (scaled={pred_scaled_val:.3f}) → {pred_actual} µg/m³")

        return {"predicted_pm25": pred_actual}

    except Exception as e:
        return {"error": str(e)}
