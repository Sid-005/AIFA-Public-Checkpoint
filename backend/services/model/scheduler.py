#!/usr/bin/env python3
"""
Walk-forward data collection scheduler.

Calls POST /infer on the inference server at a fixed interval so that
signals are generated and persisted to positions.db autonomously —
no browser or frontend required.

Usage:
    python3 scheduler.py                   # default: every 60 minutes
    python3 scheduler.py --interval 30     # every 30 minutes
    python3 scheduler.py --once            # single run then exit (for testing)
"""

import argparse
import time
import json
import urllib.request
import urllib.error
from datetime import datetime

INFER_URL   = "http://127.0.0.1:8000/infer"
HEALTH_URL  = "http://127.0.0.1:8000/health"

                                                                        
MARKET_OPEN_HOUR  = 9
MARKET_CLOSE_HOUR = 17                                


def _now() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def _is_market_window() -> bool:
    """Return True if current HKT time is within the scheduler window (Mon–Fri 09:00–17:00)."""
    try:
        import pytz
        hkt = pytz.timezone("Asia/Hong_Kong")
        now = datetime.now(hkt)
        if now.weekday() >= 5:                                
            return False
        return MARKET_OPEN_HOUR <= now.hour < MARKET_CLOSE_HOUR
    except Exception:
        return True                                    


def _health_check() -> bool:
    try:
        with urllib.request.urlopen(HEALTH_URL, timeout=5) as r:
            data = json.loads(r.read())
            return data.get("status") == "ok"
    except Exception:
        return False


def _run_infer():
    payload = json.dumps({"num_recommendations": 0}).encode()
    req = urllib.request.Request(
        INFER_URL,
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return json.loads(r.read())
    except urllib.error.URLError as e:
        print(f"[{_now()}]  ERROR  /infer failed: {e.reason}")
        return None
    except Exception as e:
        print(f"[{_now()}]  ERROR  unexpected: {e}")
        return None


def run_once():
    print(f"[{_now()}]  Checking inference server health...", flush=True)
    if not _health_check():
        print(f"[{_now()}]  ERROR  Inference server not reachable at {INFER_URL}")
        print(f"         Start it with:  python3 inference_server.py")
        return False

    print(f"[{_now()}]  Running inference...", flush=True)
    result = _run_infer()
    if result is None:
        return False

    signals = result.get("signals", [])
    fetch_ms = result.get("fetch_ms", 0)
    infer_ms = result.get("inference_ms", 0)
    market_closed = signals[0]["market_closed"] if signals else None

    print(
        f"[{_now()}]  OK  {len(signals)} signals  "
        f"fetch={fetch_ms:.0f}ms  infer={infer_ms:.0f}ms  "
        f"market_closed={market_closed}",
        flush=True,
    )
    for s in signals:
        print(
            f"         {s['symbol']:<12} {s['recommendation']:<12} "
            f"entry={s['entry_price']:.2f}  "
            f"tp={s['target_price']:.2f}  sl={s['stop_loss']:.2f}  "
            f"score={s['score']:.5f}",
            flush=True,
        )
    return True


def run_loop(interval_minutes: int, respect_market_hours: bool = True):
    interval_sec = interval_minutes * 60
    hours_note = " (Mon–Fri 09:00–17:00 HKT only)" if respect_market_hours else " (unrestricted)"
    print(f"[{_now()}]  Scheduler started — calling /infer every {interval_minutes} min{hours_note}")
    print(f"         Press Ctrl+C to stop.\n", flush=True)

    while True:
        if respect_market_hours and not _is_market_window():
            try:
                import pytz
                hkt = pytz.timezone("Asia/Hong_Kong")
                now_hkt = datetime.now(hkt)
                print(f"[{_now()}]  Outside market window ({now_hkt.strftime('%a %H:%M HKT')}) — sleeping 10 min", flush=True)
            except Exception:
                print(f"[{_now()}]  Outside market window — sleeping 10 min", flush=True)
            time.sleep(600)                             
            continue

        run_once()
        next_run = datetime.fromtimestamp(time.time() + interval_sec).strftime("%H:%M:%S")
        print(f"[{_now()}]  Next run at {next_run}\n", flush=True)
        time.sleep(interval_sec)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Walk-forward inference scheduler")
    parser.add_argument(
        "--interval", type=int, default=60,
        help="Minutes between /infer calls (default: 60)"
    )
    parser.add_argument(
        "--once", action="store_true",
        help="Run once and exit (useful for testing)"
    )
    parser.add_argument(
        "--no-market-hours", action="store_true",
        help="Ignore market hours check (useful for testing outside HKT hours)"
    )
    args = parser.parse_args()

    if args.once:
        run_once()
    else:
        try:
            run_loop(args.interval, respect_market_hours=not args.no_market_hours)
        except KeyboardInterrupt:
            print(f"\n[{_now()}]  Scheduler stopped.")
