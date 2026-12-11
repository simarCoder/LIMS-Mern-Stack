"""
Erba EM200 / EM360 Online LIMS Driver (ASTM E1394-97 TCP Bridge) for Labora+ LIMS.

Features:
  - Listens on TCP port (default 12377) for Erba EM200 ASTM frames.
  - Verifies checksums and sends ACK (0x06) / NAK (0x15) to the EM200 analyzer.
  - Reads settings from `em200_driver_config.json` (or CLI args / env vars).
  - Verifies online LIMS connectivity via `/api/lis/ping` on startup.
  - Queues results in a local SQLite buffer (`em200_pending_queue.db`) if internet
    or online LIMS is temporarily unreachable, and retries automatically every 15s.

Usage:
  1. Copy `em200_driver_config.example.json` to `em200_driver_config.json` and set your online LIMS URL & LIS API Key.
  2. Double-click `start_em200_driver.bat` (or run `python backend/scripts/em200_astm_bridge.py`).
"""
import argparse
import json
import logging
import os
import socket
import sqlite3
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

ENQ = b"\x05"
ACK = b"\x06"
NAK = b"\x15"
EOT = b"\x04"
STX = 0x02
ETX = 0x03
ETB = 0x17

SCRIPT_DIR = Path(__file__).resolve().parent
DEFAULT_CONFIG_PATH = SCRIPT_DIR / "em200_driver_config.json"
QUEUE_DB_PATH = SCRIPT_DIR / "em200_pending_queue.db"
RETRY_INTERVAL_SECONDS = 15

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [EM200-DRIVER] %(levelname)s: %(message)s",
)
logger = logging.getLogger("em200_driver")
_queue_lock = threading.Lock()


def init_queue_db() -> None:
    with _queue_lock:
        conn = sqlite3.connect(QUEUE_DB_PATH)
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS pending_astm (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                astm_message TEXT NOT NULL,
                attempts INTEGER NOT NULL DEFAULT 0,
                last_error TEXT,
                created_at REAL NOT NULL
            )
            """
        )
        conn.commit()
        conn.close()


def enqueue_pending(astm_message: str, error_msg: str) -> None:
    with _queue_lock:
        conn = sqlite3.connect(QUEUE_DB_PATH)
        conn.execute(
            "INSERT INTO pending_astm (astm_message, attempts, last_error, created_at) VALUES (?, 1, ?, ?)",
            (astm_message, error_msg[:500], time.time()),
        )
        conn.commit()
        conn.close()
    logger.warning("Saved EM200 result to offline retry queue (%s).", QUEUE_DB_PATH.name)


def compute_astm_checksum(frame_body: bytes) -> str:
    """Compute ASTM E1381 2-hex-digit checksum (sum of bytes after STX through ETX/ETB mod 256)."""
    return f"{sum(frame_body) & 0xFF:02X}"


def ping_lims(lims_url: str, api_key: str) -> bool:
    """Verify connectivity and API key authentication against online/local LIMS."""
    endpoint = f"{lims_url.rstrip('/')}/api/lis/ping"
    req = urllib.request.Request(
        endpoint,
        headers={"Accept": "application/json", "X-LIS-API-Key": api_key},
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            body = resp.read().decode("utf-8", errors="replace")
            logger.info("Online LIMS Ping OK (%s): %s", resp.status, body)
            return True
    except urllib.error.HTTPError as exc:
        logger.error("LIMS Ping HTTP %s: %s", exc.code, exc.read().decode("utf-8", errors="replace"))
    except Exception as exc:
        logger.warning("LIMS Ping unreachable (%s) — offline retry queue is active.", exc)
    return False


def post_to_lims(lims_url: str, api_key: str, astm_message: str, queue_on_fail: bool = True) -> bool:
    """Send completed ASTM message to LIMS /api/lis/em200-results."""
    endpoint = f"{lims_url.rstrip('/')}/api/lis/em200-results"
    body = json.dumps({
        "analyzer_model": "Erba EM200",
        "astm_message": astm_message,
    }).encode("utf-8")

    req = urllib.request.Request(
        endpoint,
        data=body,
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "X-LIS-API-Key": api_key,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            resp_body = resp.read().decode("utf-8", errors="replace")
            logger.info("LIMS sync OK (%s): %s", resp.status, resp_body)
            return True
    except urllib.error.HTTPError as exc:
        err_text = exc.read().decode("utf-8", errors="replace")
        logger.error("LIMS sync HTTP %s: %s", exc.code, err_text)
        # Do not retry 4xx client/validation errors indefinitely; retry 5xx server errors
        if queue_on_fail and exc.code >= 500:
            enqueue_pending(astm_message, f"HTTP {exc.code}: {err_text}")
        return False
    except Exception as exc:
        logger.error("LIMS sync network error: %s", exc)
        if queue_on_fail:
            enqueue_pending(astm_message, str(exc))
        return False


def retry_worker(lims_url: str, api_key: str) -> None:
    """Background worker that flushes queued EM200 results once online LIMS is reachable."""
    while True:
        time.sleep(RETRY_INTERVAL_SECONDS)
        with _queue_lock:
            conn = sqlite3.connect(QUEUE_DB_PATH)
            rows = conn.execute(
                "SELECT id, astm_message FROM pending_astm ORDER BY id ASC LIMIT 10"
            ).fetchall()
            conn.close()

        for row_id, astm_msg in rows:
            ok = post_to_lims(lims_url, api_key, astm_msg, queue_on_fail=False)
            if ok:
                with _queue_lock:
                    conn = sqlite3.connect(QUEUE_DB_PATH)
                    conn.execute("DELETE FROM pending_astm WHERE id = ?", (row_id,))
                    conn.commit()
                    conn.close()
                logger.info("Flushed queued EM200 result #%d to online LIMS.", row_id)
            else:
                with _queue_lock:
                    conn = sqlite3.connect(QUEUE_DB_PATH)
                    conn.execute(
                        "UPDATE pending_astm SET attempts = attempts + 1 WHERE id = ?",
                        (row_id,),
                    )
                    conn.commit()
                    conn.close()
                break


def handle_client(conn: socket.socket, addr, lims_url: str, api_key: str) -> None:
    logger.info("EM200 connected from %s:%s", addr[0], addr[1])
    buffer = bytearray()
    message_chunks = []

    try:
        while True:
            data = conn.recv(4096)
            if not data:
                break

            for byte in data:
                if byte == ENQ[0]:
                    logger.debug("RX <ENQ> -> TX <ACK>")
                    buffer.clear()
                    message_chunks.clear()
                    conn.sendall(ACK)
                elif byte == EOT[0]:
                    logger.debug("RX <EOT>")
                    if message_chunks:
                        full_msg = "".join(message_chunks)
                        message_chunks.clear()
                        logger.info("Complete ASTM message received (%d chars). Syncing to LIMS...", len(full_msg))
                        threading.Thread(
                            target=post_to_lims,
                            args=(lims_url, api_key, full_msg, True),
                            daemon=True,
                        ).start()
                else:
                    buffer.append(byte)
                    if byte == 0x0A and STX in buffer:
                        stx_idx = buffer.index(STX)
                        frame = bytes(buffer[stx_idx:])
                        buffer.clear()

                        end_idx = -1
                        if ETX in frame:
                            end_idx = frame.index(ETX)
                        elif ETB in frame:
                            end_idx = frame.index(ETB)

                        if end_idx != -1 and len(frame) >= end_idx + 3:
                            body_for_cs = frame[1 : end_idx + 1]
                            rx_cs = frame[end_idx + 1 : end_idx + 3].decode("ascii", errors="ignore").upper()
                            calc_cs = compute_astm_checksum(body_for_cs)
                            if rx_cs == calc_cs:
                                text_part = body_for_cs[1:-1].decode("utf-8", errors="replace")
                                message_chunks.append(text_part)
                                conn.sendall(ACK)
                            else:
                                logger.warning("Checksum mismatch (RX=%s, CALC=%s) -> TX <NAK>", rx_cs, calc_cs)
                                conn.sendall(NAK)
                        else:
                            conn.sendall(ACK)
    except Exception as exc:
        logger.error("Connection error with %s:%s: %s", addr[0], addr[1], exc)
    finally:
        conn.close()
        logger.info("EM200 disconnected (%s:%s)", addr[0], addr[1])


def load_driver_config() -> dict:
    if DEFAULT_CONFIG_PATH.exists():
        try:
            return json.loads(DEFAULT_CONFIG_PATH.read_text(encoding="utf-8"))
        except Exception as exc:
            logger.warning("Could not parse %s: %s", DEFAULT_CONFIG_PATH.name, exc)
    return {}


def run_server(host: str, port: int, lims_url: str, api_key: str) -> None:
    init_queue_db()
    ping_lims(lims_url, api_key)
    threading.Thread(target=retry_worker, args=(lims_url, api_key), daemon=True).start()

    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind((host, port))
    srv.listen(5)
    logger.info("Erba EM200 Online LIMS Driver listening on %s:%d -> %s", host, port, lims_url)

    try:
        while True:
            conn, addr = srv.accept()
            t = threading.Thread(
                target=handle_client,
                args=(conn, addr, lims_url, api_key),
                daemon=True,
            )
            t.start()
    except KeyboardInterrupt:
        logger.info("Shutting down EM200 driver.")
    finally:
        srv.close()


if __name__ == "__main__":
    cfg = load_driver_config()
    parser = argparse.ArgumentParser(description="Erba EM200 Online LIMS Driver (ASTM TCP Bridge)")
    parser.add_argument("--host", default=cfg.get("host") or "0.0.0.0", help="Bind IP address (default: 0.0.0.0)")
    parser.add_argument(
        "--port",
        type=int,
        default=int(cfg.get("port") or os.environ.get("EM200_PORT", 12377)),
        help="TCP port (default: 12377)",
    )
    parser.add_argument(
        "--lims-url",
        default=cfg.get("lims_url") or os.environ.get("LIMS_URL", "http://127.0.0.1:5000"),
        help="Online or local LIMS URL (e.g. https://your-lims.vercel.app)",
    )
    parser.add_argument(
        "--api-key",
        default=cfg.get("api_key") or os.environ.get("LIS_API_KEY", ""),
        help="X-LIS-API-Key for LIMS",
    )
    args = parser.parse_args()

    if not args.api_key:
        logger.warning("LIS_API_KEY is empty; set it in em200_driver_config.json, --api-key, or LIS_API_KEY env var.")
    run_server(args.host, args.port, args.lims_url, args.api_key)
