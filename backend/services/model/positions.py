#!/usr/bin/env python3
from __future__ import annotations
"""
Position state machine backed by SQLite.

States:
  PENDING  → signal generated, waiting for entry fill
  OPEN     → position entered (price crossed entry)
  TP_HIT   → take-profit triggered
  SL_HIT   → stop-loss triggered
  EXPIRED  → signal superseded by a newer signal for the same ticker
  CLOSED   → manually closed

Transitions happen in the TP/SL monitor (monitor.py) or when new signals arrive.
"""

import os
import sqlite3
import json
import logging
from datetime import datetime, timezone
from typing import Optional

log = logging.getLogger("positions")

DB_PATH = os.environ.get(
    "AIFA_DB_PATH",
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "data", "positions.db"),
)


def _ensure_dir(path: str):
    os.makedirs(os.path.dirname(path), exist_ok=True)


def get_connection(db_path: str = DB_PATH) -> sqlite3.Connection:
    _ensure_dir(db_path)
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    _create_tables(conn)
    return conn


def _create_tables(conn: sqlite3.Connection):
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS positions (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            symbol          TEXT    NOT NULL,
            state           TEXT    NOT NULL DEFAULT 'PENDING',
            signal_date     TEXT    NOT NULL,
            signal_time     TEXT    NOT NULL,
            entry_price     REAL    NOT NULL,
            target_price    REAL    NOT NULL,
            stop_loss       REAL    NOT NULL,
            current_price   REAL,
            predicted_return REAL,
            confidence      REAL,
            score           REAL,
            atr             REAL,
            recommendation  TEXT,
            filled_at       TEXT,
            closed_at       TEXT,
            close_reason    TEXT,
            close_price     REAL,
            pnl             REAL,
            created_at      TEXT    NOT NULL DEFAULT (datetime('now')),
            updated_at      TEXT    NOT NULL DEFAULT (datetime('now')),
            meta            TEXT    DEFAULT '{}'
        );

        CREATE INDEX IF NOT EXISTS idx_pos_symbol ON positions(symbol);
        CREATE INDEX IF NOT EXISTS idx_pos_state  ON positions(state);
        CREATE INDEX IF NOT EXISTS idx_pos_created ON positions(created_at);

        -- Event log for audit trail
        CREATE TABLE IF NOT EXISTS position_events (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            position_id INTEGER NOT NULL REFERENCES positions(id),
            event       TEXT    NOT NULL,
            old_state   TEXT,
            new_state   TEXT,
            price       REAL,
            details     TEXT    DEFAULT '{}',
            created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
        );

        CREATE INDEX IF NOT EXISTS idx_evt_pos ON position_events(position_id);
    """)
    conn.commit()


                                                                             
              
                                                                             
class PositionManager:
    def __init__(self, db_path: str = DB_PATH):
        self.conn = get_connection(db_path)

    def close(self):
        self.conn.close()

                                                                              
    def open_signal(self, *, symbol: str, signal_date: str, signal_time: str,
                    entry_price: float, target_price: float, stop_loss: float,
                    predicted_return: float = 0.0, confidence: float = 0.0,
                    score: float = 0.0, atr: float = 0.0,
                    recommendation: str = "Buy", current_price: float = 0.0,
                    meta: dict | None = None) -> int:
        """Insert a new PENDING position and expire any existing open position for this symbol."""

                                                          
        self._expire_existing(symbol)

        cur = self.conn.execute("""
            INSERT INTO positions
                (symbol, state, signal_date, signal_time, entry_price, target_price,
                 stop_loss, current_price, predicted_return, confidence, score, atr,
                 recommendation, meta)
            VALUES (?, 'PENDING', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (symbol, signal_date, signal_time, entry_price, target_price,
              stop_loss, current_price, predicted_return, confidence, score, atr,
              recommendation, json.dumps(meta or {})))
        self.conn.commit()
        pos_id = cur.lastrowid
        self._log_event(pos_id, "SIGNAL_CREATED", None, "PENDING", current_price)
        return pos_id

                                                                              
    def fill(self, pos_id: int, fill_price: float):
        """PENDING → OPEN."""
        row = self._get(pos_id)
        if row["state"] != "PENDING":
            return
        now = datetime.now(timezone.utc).isoformat()
        self.conn.execute("""
            UPDATE positions SET state='OPEN', current_price=?, filled_at=?, updated_at=?
            WHERE id=?
        """, (fill_price, now, now, pos_id))
        self.conn.commit()
        self._log_event(pos_id, "FILLED", "PENDING", "OPEN", fill_price)

    def hit_tp(self, pos_id: int, price: float):
        """OPEN → TP_HIT."""
        self._close(pos_id, price, "TP_HIT")

    def hit_sl(self, pos_id: int, price: float):
        """OPEN → SL_HIT."""
        self._close(pos_id, price, "SL_HIT")

    def manual_close(self, pos_id: int, price: float):
        """OPEN → CLOSED."""
        self._close(pos_id, price, "CLOSED")

    def update_price(self, pos_id: int, price: float):
        """Update current_price on a live position (PENDING or OPEN)."""
        now = datetime.now(timezone.utc).isoformat()
        self.conn.execute("""
            UPDATE positions SET current_price=?, updated_at=?
            WHERE id=? AND state IN ('PENDING', 'OPEN')
        """, (price, now, pos_id))
        self.conn.commit()

                                                                              
    def get_open_positions(self) -> list[dict]:
        """Return all PENDING + OPEN positions."""
        rows = self.conn.execute(
            "SELECT * FROM positions WHERE state IN ('PENDING', 'OPEN') ORDER BY created_at DESC"
        ).fetchall()
        return [dict(r) for r in rows]

    def get_all_positions(self, limit: int = 100) -> list[dict]:
        rows = self.conn.execute(
            "SELECT * FROM positions ORDER BY created_at DESC LIMIT ?", (limit,)
        ).fetchall()
        return [dict(r) for r in rows]

    def get_position(self, pos_id: int) -> Optional[dict]:
        row = self._get(pos_id)
        return dict(row) if row else None

    def get_events(self, pos_id: int) -> list[dict]:
        rows = self.conn.execute(
            "SELECT * FROM position_events WHERE position_id=? ORDER BY created_at ASC", (pos_id,)
        ).fetchall()
        return [dict(r) for r in rows]

    def get_symbol_active(self, symbol: str) -> Optional[dict]:
        """Get the active (PENDING/OPEN) position for a symbol, if any."""
        row = self.conn.execute(
            "SELECT * FROM positions WHERE symbol=? AND state IN ('PENDING','OPEN') LIMIT 1",
            (symbol,)
        ).fetchone()
        return dict(row) if row else None

                                                                              
    def _get(self, pos_id: int):
        return self.conn.execute("SELECT * FROM positions WHERE id=?", (pos_id,)).fetchone()

    def _expire_existing(self, symbol: str):
        """PENDING/OPEN → EXPIRED for all active positions with this symbol."""
        now = datetime.now(timezone.utc).isoformat()
        rows = self.conn.execute(
            "SELECT id, state FROM positions WHERE symbol=? AND state IN ('PENDING','OPEN')",
            (symbol,)
        ).fetchall()
        for row in rows:
            self.conn.execute("""
                UPDATE positions SET state='EXPIRED', close_reason='SUPERSEDED',
                       closed_at=?, updated_at=?
                WHERE id=?
            """, (now, now, row["id"]))
            self._log_event(row["id"], "EXPIRED", row["state"], "EXPIRED", None,
                            details={"reason": "superseded_by_new_signal"})
        if rows:
            self.conn.commit()

    def _close(self, pos_id: int, price: float, reason: str):
        row = self._get(pos_id)
        if not row or row["state"] not in ("PENDING", "OPEN"):
            return
        pnl = (price - row["entry_price"]) / row["entry_price"] if row["entry_price"] else 0.0
        now = datetime.now(timezone.utc).isoformat()
        self.conn.execute("""
            UPDATE positions SET state=?, close_reason=?, close_price=?, pnl=?,
                   closed_at=?, updated_at=?
            WHERE id=?
        """, (reason, reason, price, pnl, now, now, pos_id))
        self.conn.commit()
        self._log_event(pos_id, reason, row["state"], reason, price, details={"pnl": pnl})

    def _log_event(self, pos_id: int, event: str, old_state: str | None,
                   new_state: str, price: float | None, details: dict | None = None):
        self.conn.execute("""
            INSERT INTO position_events (position_id, event, old_state, new_state, price, details)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (pos_id, event, old_state, new_state, price, json.dumps(details or {})))
        self.conn.commit()
