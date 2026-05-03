#!/usr/bin/env python3
from __future__ import annotations
"""
Server-side TP/SL price monitor.

Runs as a background task inside the FastAPI process.  Every `POLL_INTERVAL`
seconds during market hours it:

1. Fetches live prices for all PENDING/OPEN positions.
2. Fills PENDING → OPEN when price crosses entry.
3. Closes OPEN → TP_HIT or SL_HIT when thresholds are breached.
4. Pushes events to connected SSE clients.

This replaces the client-side polling approach in page.tsx.
"""

import asyncio
import json
import logging
import time
from datetime import datetime
from typing import AsyncGenerator

import pytz
import yfinance as yf

from positions import PositionManager, DB_PATH

log = logging.getLogger("monitor")

POLL_INTERVAL = 15                                                    
HKT = pytz.timezone("Asia/Hong_Kong")

                                                              
_subscribers: list[asyncio.Queue] = []


def subscribe() -> asyncio.Queue:
    q: asyncio.Queue = asyncio.Queue()
    _subscribers.append(q)
    return q


def unsubscribe(q: asyncio.Queue):
    if q in _subscribers:
        _subscribers.remove(q)


async def _broadcast(event: dict):
    """Push an event to every connected SSE client."""
    payload = json.dumps(event)
    for q in list(_subscribers):
        try:
            q.put_nowait(payload)
        except asyncio.QueueFull:
            pass                            


def _is_market_open() -> bool:
    now = datetime.now(HKT)
    if now.weekday() >= 5:
        return False
    h = now.hour
                                                          
    return 9 <= h < 16


def _fetch_prices(symbols: list[str]) -> dict[str, float]:
    """Batch-fetch latest prices via yfinance.  Returns {symbol: price}."""
    prices: dict[str, float] = {}
    for sym in symbols:
        try:
            t = yf.Ticker(sym)
            info = t.fast_info
            price = getattr(info, "last_price", None) or getattr(info, "previous_close", None)
            if price:
                prices[sym] = float(price)
        except Exception as exc:
            log.debug("Price fetch failed for %s: %s", sym, exc)
    return prices


async def monitor_loop():
    """Main monitoring coroutine — runs forever."""
    log.info("TP/SL monitor started (poll every %ds)", POLL_INTERVAL)

    while True:
        try:
            if not _is_market_open():
                await asyncio.sleep(60)                                       
                continue

            pm = PositionManager()
            try:
                positions = pm.get_open_positions()
                if not positions:
                    await asyncio.sleep(POLL_INTERVAL)
                    continue

                symbols = list({p["symbol"] for p in positions})
                prices = await asyncio.get_event_loop().run_in_executor(None, _fetch_prices, symbols)

                for pos in positions:
                    sym = pos["symbol"]
                    price = prices.get(sym)
                    if price is None:
                        continue

                    pid = pos["id"]
                    pm.update_price(pid, price)

                    if pos["state"] == "PENDING":
                                                                                    
                        entry = pos["entry_price"]
                        if abs(price - entry) / entry < 0.015:
                            pm.fill(pid, price)
                            await _broadcast({
                                "type": "FILL",
                                "position_id": pid,
                                "symbol": sym,
                                "price": price,
                                "timestamp": datetime.utcnow().isoformat() + "Z",
                            })
                            log.info("FILL %s @ %.2f (position %d)", sym, price, pid)

                    elif pos["state"] == "OPEN":
                        tp = pos["target_price"]
                        sl = pos["stop_loss"]

                        if price >= tp:
                            pm.hit_tp(pid, price)
                            pnl = (price - pos["entry_price"]) / pos["entry_price"]
                            await _broadcast({
                                "type": "TP_HIT",
                                "position_id": pid,
                                "symbol": sym,
                                "price": price,
                                "pnl": round(pnl * 100, 2),
                                "timestamp": datetime.utcnow().isoformat() + "Z",
                            })
                            log.info("TP_HIT %s @ %.2f (pnl %.2f%%)", sym, price, pnl * 100)

                        elif price <= sl:
                            pm.hit_sl(pid, price)
                            pnl = (price - pos["entry_price"]) / pos["entry_price"]
                            await _broadcast({
                                "type": "SL_HIT",
                                "position_id": pid,
                                "symbol": sym,
                                "price": price,
                                "pnl": round(pnl * 100, 2),
                                "timestamp": datetime.utcnow().isoformat() + "Z",
                            })
                            log.info("SL_HIT %s @ %.2f (pnl %.2f%%)", sym, price, pnl * 100)

                        else:
                                                                     
                            await _broadcast({
                                "type": "PRICE_UPDATE",
                                "position_id": pid,
                                "symbol": sym,
                                "price": price,
                                "entry_price": pos["entry_price"],
                                "target_price": tp,
                                "stop_loss": sl,
                                "timestamp": datetime.utcnow().isoformat() + "Z",
                            })

            finally:
                pm.close()

        except Exception as exc:
            log.error("Monitor loop error: %s", exc, exc_info=True)

        await asyncio.sleep(POLL_INTERVAL)


async def sse_generator(queue: asyncio.Queue) -> AsyncGenerator[str, None]:
    """Yield SSE-formatted events from the subscriber queue."""
    try:
        while True:
            data = await queue.get()
            yield f"data: {data}\n\n"
    except asyncio.CancelledError:
        pass
