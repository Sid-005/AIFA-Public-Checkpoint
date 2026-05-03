#!/usr/bin/env python3
from __future__ import annotations
"""
Persistent FastAPI inference server for intraday stock predictions.

Runs as a long-lived process that keeps the model hot in memory and supports:

- POST /infer          → run inference for all stocks, return ranked signals
- GET  /health         → liveness check
- GET  /positions      → current open positions from SQLite state machine

The Node backend (server.js) calls this service for model recommendations.
"""

import os
import sys
import time
import logging
import json
from urllib import request as urlrequest
from urllib.error import HTTPError, URLError
from datetime import datetime, date
from contextlib import asynccontextmanager
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Optional

import asyncio

import numpy as np
import pandas as pd
import torch
import yfinance as yf
from fastapi import FastAPI, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

                                                                             
                                                                             
                                                                             
MODEL_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, MODEL_DIR)

from model import FeatExtractor                                               
from model_return_prediction import HybridReturnPredictionModel
from positions import PositionManager
from monitor import monitor_loop, subscribe, unsubscribe, sse_generator

                                                                             
        
                                                                             
MODEL_PATH = os.path.join(MODEL_DIR, "intraday_model_v2.1.pth")                    
LEGACY_MODEL_PATH = os.path.join(MODEL_DIR, "intraday_model_best.pth")                           
INPUT_SIZE = 6                                                       
SEQUENCE_LENGTH = 32
HIDDEN_SIZE = 64
NUM_FEAT_LAYERS = 2
NUM_PRE_LAYERS = 2
NUM_HEADS = 4
DROPOUT = 0.1

                                                                 
BARS_PER_DAY = 7

                                                     
ATR_WINDOW = 14
# Stop distance fixed in ATR units (volatility-based invalidation).
K_SL = 1.0
# Take-profit distance: score-scaled between these ATR multiples within each /infer batch.
K_TP_MIN_MULT = 1.5
K_TP_MAX_MULT = 4.0
# Midpoint when all scores tie (used only for that edge case).
K_TP = (K_TP_MIN_MULT + K_TP_MAX_MULT) / 2.0

HK_STOCKS = [
    "0001.HK", "0002.HK", "0003.HK", "0005.HK", "0006.HK", "0011.HK",
    "0012.HK", "0016.HK", "0017.HK", "0019.HK", "0027.HK", "0066.HK",
    "0083.HK", "0135.HK", "0175.HK", "0267.HK", "0291.HK", "0376.HK",
    "0384.HK", "0386.HK", "0388.HK", "0392.HK", "0656.HK", "0659.HK",
    "0669.HK", "0688.HK", "0700.HK", "0762.HK", "0823.HK", "0836.HK",
    "0857.HK", "0883.HK", "0939.HK", "0941.HK", "0966.HK", "0992.HK",
    "0998.HK", "1088.HK", "1109.HK", "1113.HK", "1211.HK", "1239.HK",
    "1299.HK", "1398.HK", "1658.HK", "1810.HK", "1813.HK", "1876.HK",
    "1928.HK", "1997.HK", "2007.HK", "2020.HK", "2282.HK", "2318.HK",
    "2319.HK", "2388.HK", "2601.HK", "2628.HK", "2899.HK", "3328.HK",
    "3690.HK", "3968.HK", "3988.HK", "6690.HK", "6818.HK", "6823.HK",
    "9618.HK", "9988.HK", "9999.HK",
]

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("inference")

                                                                             
                                                                         
                                                                             
_data_cache: dict = {"df": None, "cached_at": 0.0, "ttl": 55 * 60}                 


def _load_backend_env_if_needed() -> None:
    env_path = os.path.normpath(os.path.join(MODEL_DIR, "..", "..", ".env"))
    if not os.path.isfile(env_path):
        return

    try:
        with open(env_path, "r", encoding="utf-8") as f:
            for raw_line in f:
                line = raw_line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, value = line.split("=", 1)
                key = key.strip()
                value = value.strip().strip('"').strip("'")
                if key and key not in os.environ:
                    os.environ[key] = value
    except Exception:
        pass


_load_backend_env_if_needed()
SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
SUPABASE_KEY = os.getenv("SUPABASE_KEY", "")
_SUPABASE_LOG_WARNED = False

# Same path as backup_logs.py → backend/logs/predictions.csv.
_PREDICTIONS_CSV_PATH = os.path.normpath(
    os.path.join(MODEL_DIR, "..", "..", "logs", "predictions.csv")
)
_PREDICTIONS_CSV_HEADER = (
    "logged_at_utc,logged_at_hkt,signal_date,symbol,recommendation,score,"
    "predicted_return,entry_price,target_price,stop_loss,atr,market_closed\n"
)


                                                                             
               
                                                                             
class ModelWrapper:
    """Holds the model + device, loads once."""

    def __init__(self):
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.model: Optional[HybridReturnPredictionModel] = None

    def load(self, path: str = MODEL_PATH, input_size: int = INPUT_SIZE):
        """Load weights. Call once at startup."""
        self.model = HybridReturnPredictionModel(
            input_size=input_size,
            hidden_size=HIDDEN_SIZE,
            num_feat_att_layers=NUM_FEAT_LAYERS,
            num_pre_att_layers=NUM_PRE_LAYERS,
            num_heads=NUM_HEADS,
            days=SEQUENCE_LENGTH,
            dropout=DROPOUT,
        ).to(self.device)

        if os.path.exists(path):
            self.model.load_model(path, strict=False)
            log.info("Loaded weights from %s (input_size=%d)", path, input_size)
        else:
            log.warning("No weights at %s — running with random init", path)

        self.model.eval()

    @torch.no_grad()
    def predict(self, features: torch.Tensor):
        """features: (1, seq_len, input_size) → (predicted_return, confidence)"""
        features = features.to(self.device)
        pred_ret, conf = self.model(features)
        return pred_ret.item(), conf.item()


wrapper = ModelWrapper()


                                                                             
              
                                                                             
def session_fraction(time_str: str) -> float:
    """Convert a bar's HH:MM:SS into a 0.0–1.0 fraction of the trading session.

    Works for both Bloomberg timestamps (09:15 … 16:00) and yfinance
    timestamps (09:30 … 15:30).  Session = 09:00–16:30 (430 min).
    """
    parts = time_str.split(":")
    h, m = int(parts[0]), int(parts[1])
    minutes_since_nine = (h - 9) * 60 + m
    return max(0.0, min(1.0, minutes_since_nine / 430.0))


_HKT = None                                                              


def _hkt_tz():
    global _HKT
    if _HKT is None:
        import pytz
        _HKT = pytz.timezone("Asia/Hong_Kong")
    return _HKT


def fetch_hourly(symbols: list[str], period: str = "1mo") -> pd.DataFrame:
    """Fetch hourly bars from yfinance using batch download (much faster than per-ticker loop).

    Returns DataFrame with columns:
    [date, time, ticker, open, high, low, close, volume, time_frac]

    Note: yfinance returns hourly timestamps in UTC regardless of exchange timezone.
    We convert to HKT before extracting date/time so that session_fraction() works
    correctly (it expects HH:MM in HKT, not UTC).
    """
                                                                                      
    now = time.time()
    if _data_cache["df"] is not None and (now - _data_cache["cached_at"]) < _data_cache["ttl"]:
        age_min = (now - _data_cache["cached_at"]) / 60
        log.info("Using cached hourly data (age %.1f min)", age_min)
        return _data_cache["df"]

    log.info("Fetching hourly bars for %d symbols via batch download...", len(symbols))
    try:
                                                                                
        raw = yf.download(
            tickers=symbols,
            period=period,
            interval="1h",
            group_by="ticker",
            auto_adjust=True,
            threads=True,
            progress=False,
        )
    except Exception as exc:
        log.error("Batch download failed: %s", exc)
        return pd.DataFrame()

    rows: list[dict] = []
    for sym in symbols:
        try:
                                                                            
            if len(symbols) == 1:
                sym_df = raw
            else:
                if sym not in raw.columns.get_level_values(0):
                    continue
                sym_df = raw[sym]

            sym_df = sym_df.dropna(subset=["Close"])
            if sym_df.empty:
                continue

            hkt = _hkt_tz()
            for ts, row in sym_df.iterrows():
                                                                           
                                                                                   
                ts_hkt = ts.astimezone(hkt) if ts.tzinfo else ts
                rows.append({
                    "date": ts_hkt.strftime("%Y-%m-%d"),
                    "time": ts_hkt.strftime("%H:%M:%S"),
                    "ticker": sym,
                    "open":   float(row["Open"]),
                    "high":   float(row["High"]),
                    "low":    float(row["Low"]),
                    "close":  float(row["Close"]),
                    "volume": float(row["Volume"]),
                })
        except Exception as exc:
            log.warning("Parsing failed for %s: %s", sym, exc)

    df = pd.DataFrame(rows)
    if not df.empty:
        df["time_frac"] = df["time"].apply(session_fraction)

                                                                                               
    now_dt = datetime.now()
    seconds_to_next_hour = (60 - now_dt.minute) * 60 - now_dt.second
    _data_cache["ttl"] = max(seconds_to_next_hour - 30, 60)                                      
    _data_cache["df"] = df
    _data_cache["cached_at"] = now
    log.info("Batch fetch complete: %d rows across %d tickers (cache TTL %ds)",
             len(df), df["ticker"].nunique() if not df.empty else 0, _data_cache["ttl"])
    return df


def build_sequences(data_df: pd.DataFrame, seq_len: int = SEQUENCE_LENGTH):
    """Build (seq_len) bar sequences per ticker for inference.

    Features: [open, high, low, close, volume, time_frac] (6 dims).
    Returns list of dicts with tensor + metadata.
    """
    sequences = []
    feat_cols = ["open", "high", "low", "close", "volume", "time_frac"]

    for ticker in data_df["ticker"].unique():
        tdf = data_df[data_df["ticker"] == ticker].sort_values(["date", "time"]).copy()

        if len(tdf) < seq_len + 1:
            continue

                                                               
        raw_close = tdf["close"].values.copy()
        for feat in ["open", "high", "low", "close", "volume"]:
            if feat == "volume":
                tdf[feat] = np.log1p(tdf[feat])
            tdf[feat] = (tdf[feat] - tdf[feat].mean()) / (tdf[feat].std() + 1e-8)
                                                                   

                                                        
        seq = tdf.iloc[-(seq_len + 1):-1]
        latest = tdf.iloc[-1]

        sequences.append({
            "ticker": ticker,
            "features": torch.FloatTensor(seq[feat_cols].values),
            "signal_date": seq.iloc[-1]["date"],
            "signal_time": seq.iloc[-1]["time"],
            "latest_date": latest["date"],
            "latest_time": latest["time"],
            "latest_close_raw": float(raw_close[-1]),
            "latest_open_raw": float(data_df[data_df["ticker"] == ticker].iloc[-1]["open"]),
        })

    return sequences


def compute_atr_for_ticker(data_df: pd.DataFrame, ticker: str, window: int = ATR_WINDOW) -> float:
    """Inline ATR on hourly bars for a single ticker."""
    tdf = data_df[data_df["ticker"] == ticker].sort_values(["date", "time"]).copy()
    if len(tdf) < window + 1:
        return float(tdf["close"].iloc[-1]) * 0.02               

    tdf["prev_close"] = tdf["close"].shift(1)
    tdf["tr"] = pd.concat([
        tdf["high"] - tdf["low"],
        (tdf["high"] - tdf["prev_close"]).abs(),
        (tdf["low"] - tdf["prev_close"]).abs(),
    ], axis=1).max(axis=1)

    atr = tdf["tr"].rolling(window, min_periods=window).mean().iloc[-1]
    return float(atr) if not pd.isna(atr) else float(tdf["close"].iloc[-1]) * 0.02


def _one_live_price(symbol: str) -> tuple[str, Optional[float]]:
    """Best-effort last trade / previous close from yfinance (for actionable entry)."""
    try:
        t = yf.Ticker(symbol)
        fi = t.fast_info
        px = getattr(fi, "last_price", None) or getattr(fi, "previous_close", None)
        if px is not None and float(px) > 0:
            return symbol, float(px)
    except Exception:
        pass
    return symbol, None


def _effective_k_tp(score: float, s_min: float, s_max: float) -> float:
    """Map model score to TP distance in ATR units, linear in rank within this batch."""
    if s_max <= s_min + 1e-12:
        return float(K_TP)
    t = (score - s_min) / (s_max - s_min)
    t = max(0.0, min(1.0, t))
    return K_TP_MIN_MULT + t * (K_TP_MAX_MULT - K_TP_MIN_MULT)


def fetch_live_prices(symbols: list[str]) -> dict[str, float]:
    """Batch-fetch live quotes for signal construction (threaded for latency)."""
    if not symbols:
        return {}
    out: dict[str, float] = {}
    max_workers = min(12, max(1, len(symbols)))
    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        futures = {pool.submit(_one_live_price, s): s for s in symbols}
        for fut in as_completed(futures, timeout=90):
            try:
                sym, px = fut.result()
                if px is not None:
                    out[sym] = px
            except Exception:
                continue
    return out


                                                                             
                           
                                                                             
class InferRequest(BaseModel):
    num_recommendations: int = 0                                                
    period: str = "1mo"                                             


class Signal(BaseModel):
    symbol: str
    recommendation: str                                      
    score: float                                             
    predicted_return: float
    confidence: float
    entry_price: float
    target_price: float
    stop_loss: float
    current_price: float
    atr: float
    signal_date: str
    signal_time: str
    latest_date: str
    latest_time: str
    is_stale: bool
    market_closed: bool


class InferResponse(BaseModel):
    signals: list[Signal]
    inference_ms: float
    fetch_ms: float
    timestamp: str


def _log_predictions_csv(signals: list[Signal]) -> None:
    """Append one row per signal to backend/logs/predictions.csv (walk-forward audit)."""
    if not signals:
        return
    import pytz

    hkt = pytz.timezone("Asia/Hong_Kong")
    now_utc = datetime.utcnow()
    logged_at_utc = now_utc.strftime("%Y-%m-%dT%H:%M:%SZ")
    logged_at_hkt = datetime.now(hkt).strftime("%Y-%m-%d %H:%M:%S HKT")

    log_dir = os.path.dirname(_PREDICTIONS_CSV_PATH)
    os.makedirs(log_dir, exist_ok=True)
    new_file = not os.path.isfile(_PREDICTIONS_CSV_PATH)

    lines: list[str] = []
    if new_file:
        lines.append(_PREDICTIONS_CSV_HEADER)
    for s in signals:
        lines.append(
            f"{logged_at_utc},{logged_at_hkt},{s.signal_date},{s.symbol},"
            f"{s.recommendation},{s.score},{s.predicted_return},"
            f"{s.entry_price},{s.target_price},{s.stop_loss},{s.atr},"
            f"{s.market_closed}\n"
        )
    with open(_PREDICTIONS_CSV_PATH, "a", encoding="utf-8") as f:
        f.writelines(lines)


                                                                             
                                       
                                                                             
@asynccontextmanager
async def lifespan(app: FastAPI):
                                                                                                   
    retrained_path = os.path.join(MODEL_DIR, "intraday_model_v2.1.pth")
    if os.path.exists(retrained_path):
        wrapper.load(retrained_path, input_size=6)
    else:
        log.warning("Retrained model (v2.1, input_size=6) not found — using legacy weights with input_size=5")
        wrapper.load(LEGACY_MODEL_PATH, input_size=5)

                                         
    monitor_task = asyncio.create_task(monitor_loop())
    log.info("TP/SL monitor background task started")
    yield
    monitor_task.cancel()
    try:
        await monitor_task
    except asyncio.CancelledError:
        pass


app = FastAPI(title="AIFA Inference Server", lifespan=lifespan)


                                                                             
           
                                                                             
@app.get("/health")
def health():
    return {
        "status": "ok",
        "model_loaded": wrapper.model is not None,
        "device": str(wrapper.device),
        "timestamp": datetime.utcnow().isoformat() + "Z",
    }


@app.post("/infer", response_model=InferResponse)
def infer(req: InferRequest = InferRequest()):
    import pytz
    hkt = pytz.timezone("Asia/Hong_Kong")
    now_hkt = datetime.now(hkt)
    market_closed = not (now_hkt.weekday() < 5 and 9 <= now_hkt.hour < 16)

                   
    t0 = time.time()
    data_df = fetch_hourly(HK_STOCKS, period=req.period)
    fetch_ms = (time.time() - t0) * 1000

    if data_df.empty:
        return InferResponse(signals=[], inference_ms=0, fetch_ms=fetch_ms,
                             timestamp=datetime.utcnow().isoformat() + "Z")

                                            
    input_size = wrapper.model.input_size if wrapper.model else 5
    feat_cols = ["open", "high", "low", "close", "volume", "time_frac"][:input_size]

                             
    sequences = build_sequences(data_df, SEQUENCE_LENGTH)
    log.info("Fetched %d rows, built %d sequences", len(data_df), len(sequences))

                       
    t1 = time.time()
    predictions = []
    for seq in sequences:
        feats = seq["features"][:, :input_size].unsqueeze(0)                        
        pred_ret, conf = wrapper.predict(feats)
        score = pred_ret * conf
        predictions.append({**seq, "predicted_return": pred_ret, "confidence": conf, "score": score})

    predictions.sort(key=lambda x: x["score"], reverse=True)
                                                                               
    top = [p for p in predictions if p["predicted_return"] > 0]
                                    
    if req.num_recommendations > 0:
        top = top[:req.num_recommendations]
    inference_ms = (time.time() - t1) * 1000
    log.info("Quality filter: %d/%d stocks pass predicted_return > 0", len(top), len(predictions))

                                                                       
    if top:
        scores = [p["score"] for p in top]
        strong_thr = float(np.percentile(scores, 66))
        buy_thr = float(np.percentile(scores, 33))
    else:
        strong_thr = buy_thr = 0.0

    score_vals = [p["score"] for p in top] if top else []
    s_min = min(score_vals) if score_vals else 0.0
    s_max = max(score_vals) if score_vals else 0.0

                           
    today_str = date.today().isoformat()
    tickers_top = [p["ticker"] for p in top]
    live_map: dict[str, float] = fetch_live_prices(tickers_top) if tickers_top else {}
    if tickers_top:
        log.info(
            "Live quotes for %d/%d tickers (used as actionable entry when present)",
            len(live_map),
            len(tickers_top),
        )

    signals: list[Signal] = []
    skipped_actionable = 0
    for p in top:
        ticker = p["ticker"]
        bar_close = float(p["latest_close_raw"])
        atr = compute_atr_for_ticker(data_df, ticker)
        if atr <= 0:
            skipped_actionable += 1
            continue

        live = live_map.get(ticker)
        structural_sl = bar_close - K_SL * atr

        if live is not None:
            if live <= structural_sl:
                skipped_actionable += 1
                continue
            entry = live
        else:
            if not market_closed:
                skipped_actionable += 1
                continue
            entry = bar_close

        k_tp = _effective_k_tp(float(p["score"]), s_min, s_max)
        tp = entry + k_tp * atr
        sl = entry - K_SL * atr
        if not (sl < entry < tp):
            skipped_actionable += 1
            continue

        if p["score"] >= strong_thr:
            label = "Strong Buy"
        elif p["score"] >= buy_thr:
            label = "Buy"
        else:
            label = "Accumulate"

        signals.append(Signal(
            symbol=ticker,
            recommendation=label,
            score=p["score"],
            predicted_return=p["predicted_return"],
            confidence=p["confidence"],
            entry_price=entry,
            target_price=tp,
            stop_loss=sl,
            current_price=entry,
            atr=atr,
            signal_date=p["signal_date"],
            signal_time=p["signal_time"],
            latest_date=p["latest_date"],
            latest_time=p["latest_time"],
            is_stale=p["latest_date"] < today_str,
            market_closed=market_closed,
        ))

    if skipped_actionable:
        log.info("Skipped %d signals (no actionable entry or already through structural stop)", skipped_actionable)

                                          
    if signals:
        try:
            _persist_signals(signals)
        except Exception as exc:
            log.warning("Failed to persist signals: %s", exc)

                           
    log.info(
        "=== SIGNALS (%d) | market_closed=%s | %s ===",
        len(signals), market_closed, datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC")
    )
    log.info("%-12s %-12s %8s %8s %8s %8s %8s %8s",
             "SYMBOL", "LABEL", "SCORE", "RET%", "ENTRY", "TARGET", "STOP", "ATR")
    for s in signals:
        log.info("%-12s %-12s %+8.5f %+7.3f%% %8.2f %8.2f %8.2f %8.4f",
                 s.symbol, s.recommendation, s.score,
                 s.predicted_return * 100,
                 s.entry_price, s.target_price, s.stop_loss, s.atr)

                              
    try:
        _log_predictions_csv(signals)
    except Exception as exc:
        log.warning("CSV prediction logging failed: %s", exc)

    try:
        _log_predictions_supabase(signals, market_closed)
    except Exception as exc:
        log.warning("Supabase logging failed: %s", exc)

    return InferResponse(
        signals=signals,
        inference_ms=round(inference_ms, 1),
        fetch_ms=round(fetch_ms, 1),
        timestamp=datetime.utcnow().isoformat() + "Z",
    )


                                                                             
                                                                 
                                                                             
def _log_predictions_supabase(signals: list[Signal], market_closed: bool) -> None:
    global _SUPABASE_LOG_WARNED

    if not signals:
        return

    is_production = (
        os.getenv("SUPABASE_ENV") == "production"
        or os.getenv("NODE_ENV") == "production"
    )
    if not is_production:
        if not _SUPABASE_LOG_WARNED:
            _SUPABASE_LOG_WARNED = True
            log.warning("Supabase logging is disabled outside production.")
        return

    if not SUPABASE_URL or not SUPABASE_KEY:
        if not _SUPABASE_LOG_WARNED:
            _SUPABASE_LOG_WARNED = True
            log.warning("SUPABASE_URL/SUPABASE_KEY not set. Prediction logging is disabled.")
        return

    timestamp = datetime.utcnow().isoformat() + "Z"
    timeframe = "Tomorrow" if market_closed else "Intraday"

    payload = [
        {
            "symbol": s.symbol,
            "current_price": s.current_price,
            "entry_price": s.entry_price,
            "target_price": s.target_price,
            "stop_loss": s.stop_loss,
            "confidence": s.score,
            "action": s.recommendation,
            "timeframe": timeframe,
            "timestamp": timestamp,
        }
        for s in signals
    ]

    req = urlrequest.Request(
        f"{SUPABASE_URL}/rest/v1/recommendations",
        data=json.dumps(payload).encode("utf-8"),
        method="POST",
        headers={
            "apikey": SUPABASE_KEY,
            "Authorization": f"Bearer {SUPABASE_KEY}",
            "Content-Type": "application/json",
            "Prefer": "return=minimal",
        },
    )

    try:
        with urlrequest.urlopen(req, timeout=10) as resp:
            status = getattr(resp, "status", 200)
            if status >= 300:
                raise RuntimeError(f"Supabase returned status {status}")
    except HTTPError as exc:
        body = exc.read().decode("utf-8", errors="ignore")
        raise RuntimeError(f"Supabase HTTPError {exc.code}: {body}") from exc
    except URLError as exc:
        raise RuntimeError(f"Supabase URLError: {exc}") from exc

    log.info("Supabase log updated: %d rows inserted into recommendations", len(signals))


def _persist_signals(signals: list[Signal]):
    """Write each signal into the position state machine as a PENDING position.

    Skips any symbol that already has an OPEN (filled) position — we don't want
    to expire a live trade just because a new inference cycle ran.  PENDING
    positions (not yet filled) are still refreshed with the latest model output.
    """
    pm = PositionManager()
    try:
        for s in signals:
            existing = pm.get_symbol_active(s.symbol)
            if existing and existing["state"] == "OPEN":
                continue
            pm.open_signal(
                symbol=s.symbol,
                signal_date=s.signal_date,
                signal_time=s.signal_time,
                entry_price=s.entry_price,
                target_price=s.target_price,
                stop_loss=s.stop_loss,
                predicted_return=s.predicted_return,
                confidence=s.confidence,
                score=s.score,
                atr=s.atr,
                recommendation=s.recommendation,
                current_price=s.current_price,
            )
    finally:
        pm.close()


                                                                             
                                                    
                                                                             
@app.get("/events")
async def sse_events(request: Request):
    """Server-Sent Events stream for TP/SL hits, fills, and price updates."""
    queue = subscribe()

    async def event_stream():
        try:
            async for chunk in sse_generator(queue):
                                              
                if await request.is_disconnected():
                    break
                yield chunk
        finally:
            unsubscribe(queue)

    return StreamingResponse(event_stream(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


                                                                             
                    
                                                                             
@app.get("/positions")
def get_positions():
    """Return all active (PENDING + OPEN) positions."""
    pm = PositionManager()
    try:
        positions = pm.get_open_positions()
        return {"positions": positions}
    finally:
        pm.close()


@app.get("/positions/all")
def get_all_positions(limit: int = 100):
    """Return all positions including closed/expired."""
    pm = PositionManager()
    try:
        positions = pm.get_all_positions(limit=limit)
        return {"positions": positions}
    finally:
        pm.close()


@app.get("/positions/{pos_id}")
def get_position(pos_id: int):
    pm = PositionManager()
    try:
        pos = pm.get_position(pos_id)
        events = pm.get_events(pos_id) if pos else []
        return {"position": pos, "events": events}
    finally:
        pm.close()


                                                                             
             
                                            
                                                                        
                                                                             
if __name__ == "__main__":
    import uvicorn
    import os
    dev = os.environ.get("AIFA_ENV", "production") == "development"
    uvicorn.run(
        "inference_server:app",
        host="0.0.0.0",
        port=8000,
        reload=dev,                                      
        workers=1,
    )
