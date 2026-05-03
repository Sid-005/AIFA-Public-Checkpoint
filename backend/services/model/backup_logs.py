"""
backup_logs.py — End-of-day upload of predictions.csv to Azure Blob Storage.

Runs as a PM2-managed process. Waits until 17:05 HKT each trading day (Mon–Fri),
then uploads backend/logs/predictions.csv to the configured Azure Blob container.

Environment variables (set in deploy script):
    AZURE_STORAGE_CONN   — Azure Storage connection string
    AZURE_STORAGE_CONTAINER — container name (default: "predictions")

Usage (standalone test):
    python3 backup_logs.py --now        # upload immediately, skip time guard
"""

import os
import sys
import time
import logging
import argparse
import datetime
from pathlib import Path

import pytz

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  [backup]  %(levelname)s  %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
log = logging.getLogger(__name__)

                                                                                
_HERE = Path(__file__).parent
_REPO_ROOT = _HERE.parent.parent.parent
_CSV_PATH = _REPO_ROOT / "backend" / "logs" / "predictions.csv"

                                                                                
_HKT = pytz.timezone("Asia/Hong_Kong")
_UPLOAD_HOUR = 17                                                 
_UPLOAD_MINUTE = 5
_POLL_INTERVAL = 60                                  
_BLOB_NAME = "predictions.csv"


def _storage_client():
    """Return an Azure BlobServiceClient using the connection string env var."""
    conn_str = os.environ.get("AZURE_STORAGE_CONN")
    if not conn_str:
        raise RuntimeError(
            "AZURE_STORAGE_CONN environment variable is not set. "
            "Set it to the Azure Storage connection string before running."
        )
    from azure.storage.blob import BlobServiceClient               
    return BlobServiceClient.from_connection_string(conn_str)


def _container_name() -> str:
    return os.environ.get("AZURE_STORAGE_CONTAINER", "predictions")


def upload_now() -> bool:
    """Upload predictions.csv to Blob Storage. Returns True on success."""
    if not _CSV_PATH.exists():
        log.warning("predictions.csv not found at %s — skipping upload", _CSV_PATH)
        return False

    size_kb = _CSV_PATH.stat().st_size / 1024
    log.info("Uploading %s (%.1f KB) to Azure Blob Storage...", _CSV_PATH.name, size_kb)

    try:
        client = _storage_client()
        container = _container_name()

        blob_client = client.get_blob_client(container=container, blob=_BLOB_NAME)
        with open(_CSV_PATH, "rb") as f:
            blob_client.upload_blob(f, overwrite=True)

        log.info("Upload complete → container '%s' / blob '%s'", container, _BLOB_NAME)
        return True

    except Exception as exc:
        log.error("Upload failed: %s", exc)
        return False


def _is_upload_window() -> bool:
    """
    Return True if it's a weekday and the current HKT time is at or after
    the scheduled upload time. Resets each day via `_last_upload_date`.
    """
    now_hkt = datetime.datetime.now(_HKT)
    if now_hkt.weekday() >= 5:                                 
        return False
    return (now_hkt.hour, now_hkt.minute) >= (_UPLOAD_HOUR, _UPLOAD_MINUTE)


def run_loop(force_now: bool = False) -> None:
    """Main loop — waits for the upload window, uploads, then waits for the next day."""
    log.info("backup_logs started  |  CSV: %s", _CSV_PATH)
    log.info("Scheduled upload: %02d:%02d HKT on trading days", _UPLOAD_HOUR, _UPLOAD_MINUTE)

    if force_now:
        log.info("--now flag set, uploading immediately")
        upload_now()
        return

    last_upload_date: datetime.date | None = None

    while True:
        now_hkt = datetime.datetime.now(_HKT)
        today = now_hkt.date()

                                                                     
        if _is_upload_window() and last_upload_date != today:
            success = upload_now()
            if success:
                last_upload_date = today

        time.sleep(_POLL_INTERVAL)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Upload prediction logs to Azure Blob Storage")
    parser.add_argument(
        "--now",
        action="store_true",
        help="Upload immediately without waiting for the scheduled time",
    )
    args = parser.parse_args()

    try:
        run_loop(force_now=args.now)
    except KeyboardInterrupt:
        log.info("Shutting down backup_logs")
        sys.exit(0)
