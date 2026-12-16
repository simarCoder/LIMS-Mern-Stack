"""HTTP routes for the Laboratory Information System (LIS) analyzer bridge."""
from functools import wraps
import hmac
import json
import os
import sqlite3
from flask import Blueprint, current_app, jsonify, request
from database import get_db
from services.auth_middleware import get_current_user
from services.common import api_error
from services.lis_service import (
    ingest_cbc_results,
    ingest_em200_results,
    lookup_order_for_em200,
    lookup_patient_for_lis,
)

bp = Blueprint("lis", __name__)


def _has_valid_lis_key():
    configured_key = (os.environ.get("LIS_API_KEY") or "").strip()
    if not configured_key:
        return False
    provided_key = (request.headers.get("X-LIS-API-Key") or "").strip()
    if not provided_key:
        auth_header = (request.headers.get("Authorization") or "").strip()
        if auth_header.lower().startswith("bearer "):
            provided_key = auth_header[7:].strip()
    if not provided_key:
        return False
    return hmac.compare_digest(provided_key, configured_key)


def lis_auth_required(f):
    """Allow access via X-LIS-API-Key (for analyzer desktop bridge) or active LIMS session."""
    @wraps(f)
    def decorated(*args, **kwargs):
        if _has_valid_lis_key() or get_current_user() is not None:
            return f(*args, **kwargs)
        return api_error("Invalid or missing LIS API key.", 401)
    return decorated


@bp.get("/api/lis/ping")
@lis_auth_required
def lis_ping():
    """Verify connectivity and API key authentication from analyzer desktop software."""
    db = get_db()
    db.execute("SELECT 1").fetchone()
    return jsonify({"status": "ok", "service": "Labora+ LIS Bridge"}), 200


@bp.get("/api/lis/lookup")
@lis_auth_required
def lis_lookup():
    """Look up patient & latest CBC order by Patient ID (P1), Order No (R1), or Machine ID."""
    query = (request.args.get("query") or "").strip()
    if not query:
        return api_error("Query parameter 'query' is required.", 400)
    connection = get_db()
    try:
        result = lookup_patient_for_lis(connection, query)
    except ValueError as exc:
        return api_error(str(exc), 400)
    if result is None:
        return api_error(f"No patient or order found matching '{query}'.", 404)
    return jsonify(result), 200


@bp.post("/api/lis/cbc-results")
@lis_auth_required
def lis_ingest_cbc():
    """Ingest full CBC payload from Erba H560 desktop software and populate matching sub-tests."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return api_error("A valid JSON object is required.", 400)

    connection = get_db()
    try:
        result = ingest_cbc_results(connection, payload)
        connection.commit()
        return jsonify({
            "message": f"CBC results synced to {result['patient_id']} ({result['order_no']}).",
            "result": result,
        }), 200
    except ValueError as exc:
        connection.rollback()
        return api_error(str(exc), 400)
    except LookupError as exc:
        connection.rollback()
        return api_error(str(exc), 404)
    except sqlite3.Error:
        connection.rollback()
        current_app.logger.exception("LIS CBC ingestion failed (SQLite)")
        return api_error("Could not save LIS CBC results.", 500)
    except Exception:
        connection.rollback()
        current_app.logger.exception("LIS CBC ingestion failed")
        return api_error("Could not save LIS CBC results.", 500)


@bp.get("/api/lis/em200-lookup")
@lis_auth_required
def lis_em200_lookup():
    """Look up patient, order & EM200-eligible tests by specimen barcode, Order No (R1), or Patient ID (P1)."""
    query = (request.args.get("query") or "").strip()
    if not query:
        return api_error("Query parameter 'query' is required.", 400)
    connection = get_db()
    try:
        result = lookup_order_for_em200(connection, query)
    except ValueError as exc:
        return api_error(str(exc), 400)
    if result is None:
        return api_error(f"No patient or order found matching '{query}'.", 404)
    return jsonify(result), 200


@bp.post("/api/lis/em200-results")
@lis_auth_required
def lis_ingest_em200():
    """Ingest Erba EM200 biochemistry results (JSON or raw ASTM E1394-97 message) and populate matching sub-tests."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return api_error("A valid JSON object is required.", 400)

    connection = get_db()
    try:
        result = ingest_em200_results(connection, payload)
        connection.commit()
        return jsonify({
            "message": f"EM200 results synced to {result['patient_id']} ({result['order_no']}).",
            "result": result,
        }), 200
    except ValueError as exc:
        connection.rollback()
        return api_error(str(exc), 400)
    except LookupError as exc:
        connection.rollback()
        return api_error(str(exc), 404)
    except sqlite3.Error:
        connection.rollback()
        current_app.logger.exception("LIS EM200 ingestion failed (SQLite)")
        return api_error("Could not save LIS EM200 results.", 500)
    except Exception:
        connection.rollback()
        current_app.logger.exception("LIS EM200 ingestion failed")
        return api_error("Could not save LIS EM200 results.", 500)


@bp.get("/api/lis/orders/<int:order_id>/ingestions")
@lis_auth_required
def list_order_lis_ingestions(order_id):
    """Retrieve stored raw analyzer payloads for an order so parameters can be inspected or re-mapped later."""
    connection = get_db()
    rows = connection.execute(
        """
        SELECT id, lims_patient_id, patient_record_id, order_id, order_no,
               machine_sample_id, analyzer_model, erba_record_id, abs_unit,
               raw_payload_json, mapped_results_json, status, created_at
        FROM lis_ingestions
        WHERE order_id = ?
        ORDER BY id DESC
        """,
        (order_id,),
    ).fetchall()

    items = []
    for row in rows:
        raw_payload = {}
        mapped_results = {}
        try:
            raw_payload = json.loads(row["raw_payload_json"]) if row["raw_payload_json"] else {}
        except Exception:
            raw_payload = {}
        try:
            mapped_results = json.loads(row["mapped_results_json"]) if row["mapped_results_json"] else {}
        except Exception:
            mapped_results = {}
        items.append({
            "id": row["id"],
            "lims_patient_id": row["lims_patient_id"],
            "patient_record_id": row["patient_record_id"],
            "order_id": row["order_id"],
            "order_no": row["order_no"],
            "machine_sample_id": row["machine_sample_id"],
            "analyzer_model": row["analyzer_model"],
            "erba_record_id": row["erba_record_id"],
            "abs_unit": row["abs_unit"],
            "status": row["status"],
            "created_at": row["created_at"],
            "raw_payload": raw_payload,
            "mapped_results": mapped_results,
        })
    return jsonify({"order_id": order_id, "ingestions": items}), 200
