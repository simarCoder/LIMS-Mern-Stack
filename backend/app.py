"""Application factory for the modular local LIMS API."""
import gzip
import os
import re
import time
from datetime import timedelta
from flask import Flask, g, request, session
from flask_cors import CORS
from dotenv import load_dotenv

load_dotenv()

from database import init_app as init_database
from routes.health import bp as health_bp
from routes.auth import bp as auth_bp
from routes.patients import bp as patients_bp
from routes.tests import bp as tests_bp
from routes.registrations import bp as registrations_bp
from routes.orders import bp as orders_bp
from routes.diagnosis import bp as diagnosis_bp
from routes.doctors import bp as doctors_bp
from routes.settings import bp as settings_bp
from routes.lis import bp as lis_bp
from routes.packages import bp as packages_bp


def _build_cors_origins(is_prod):
    """Build environment-aware CORS allowlist instead of wildcard origins in production."""
    raw = os.environ.get("ALLOWED_ORIGINS", "").strip()
    origins = [o.strip().rstrip("/") for o in raw.split(",") if o.strip()]

    if is_prod:
        # Allow Vercel frontend deployments & Render backend origin by default when not explicitly overridden
        if not origins:
            origins = [
                re.compile(r"^https://([a-zA-Z0-9-]+\.)*vercel\.app$"),
                "https://laboralims.onrender.com",
            ]
        return origins

    # Local development / LAN access
    origins.extend([
        re.compile(r"^https?://localhost(:\d+)?$"),
        re.compile(r"^https?://127\.0\.0\.1(:\d+)?$"),
        re.compile(r"^https?://192\.168\.\d+\.\d+(:\d+)?$"),
        re.compile(r"^https?://10\.\d+\.\d+\.\d+(:\d+)?$"),
    ])
    return origins


def create_app():
    app = Flask(__name__)

    is_prod = bool(
        os.environ.get("RENDER")
        or os.environ.get("FLASK_ENV", "").lower() == "production"
    )
    cookie_secure_env = os.environ.get("SESSION_COOKIE_SECURE", "").strip().lower()
    cookie_secure = (cookie_secure_env in ("1", "true", "yes")) if cookie_secure_env else is_prod
    cookie_samesite = os.environ.get(
        "SESSION_COOKIE_SAMESITE",
        "None" if cookie_secure else "Lax",
    )

    # Session & Security Configuration (6-hour inactivity termination)
    inactivity_hours = float(os.environ.get("SESSION_INACTIVITY_HOURS", "6"))
    inactivity_seconds = max(60, int(inactivity_hours * 3600))
    app.secret_key = os.environ.get(
        "FLASK_SECRET_KEY", "lims-security-session-key-dev-wal-2026-local"
    )
    app.config.update(
        SESSION_COOKIE_NAME="lims_session",
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE=cookie_samesite,
        SESSION_COOKIE_SECURE=cookie_secure,
        PERMANENT_SESSION_LIFETIME=timedelta(seconds=inactivity_seconds),
        SESSION_REFRESH_EACH_REQUEST=False,
        SESSION_INACTIVITY_SECONDS=inactivity_seconds,
    )

    @app.before_request
    def enforce_session_inactivity_timeout():
        # Keep-alive / analyzer ping endpoints must NOT refresh a user's inactivity clock
        if request.path in ("/api/health", "/api/lis/ping"):
            return None
        if "user_id" in session:
            now_ts = int(time.time())
            last_active = session.get("last_active")
            timeout_sec = app.config["SESSION_INACTIVITY_SECONDS"]
            try:
                expired = last_active is None or (now_ts - int(last_active)) > timeout_sec
            except (TypeError, ValueError):
                expired = True
            if expired:
                session.clear()
                g.clear_session_cookie = True
            else:
                session["last_active"] = now_ts
                session.modified = True
        return None

    @app.after_request
    def apply_security_and_compression(response):
        if getattr(g, "clear_session_cookie", False):
            response.delete_cookie(
                app.config["SESSION_COOKIE_NAME"],
                path="/",
                samesite=app.config["SESSION_COOKIE_SAMESITE"],
                secure=app.config["SESSION_COOKIE_SECURE"],
                httponly=True,
            )

        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        if request.path.startswith("/api/auth/") or request.path.startswith(
            ("/api/patients", "/api/samples", "/api/diagnosis", "/api/collections")
        ):
            response.headers.setdefault("Cache-Control", "no-store")

        if (
            200 <= response.status_code < 300
            and not response.direct_passthrough
            and not response.headers.get("Content-Encoding")
            and "gzip" in (request.headers.get("Accept-Encoding") or "").lower()
            and (
                response.mimetype == "application/json"
                or (response.mimetype or "").startswith("text/")
            )
        ):
            raw_body = response.get_data()
            if len(raw_body) >= 512:
                compressed = gzip.compress(raw_body, compresslevel=5)
                if len(compressed) < len(raw_body):
                    response.set_data(compressed)
                    response.headers["Content-Encoding"] = "gzip"
                    response.headers["Content-Length"] = str(len(compressed))
                    response.headers["Vary"] = "Accept-Encoding"
        return response

    # CORS configured with explicit origins in production
    CORS(
        app,
        resources={r"/api/*": {"origins": _build_cors_origins(is_prod)}},
        supports_credentials=True,
    )

    is_reloader_parent = (
        __name__ == "__main__"
        and os.environ.get("FLASK_RELOAD", "1") == "1"
        and not os.environ.get("RENDER")
        and os.environ.get("WERKZEUG_RUN_MAIN") != "true"
    )
    if not is_reloader_parent:
        init_database(app)
    for blueprint in (
        health_bp, auth_bp, patients_bp, tests_bp, packages_bp,
        registrations_bp, orders_bp, diagnosis_bp,
        doctors_bp, settings_bp, lis_bp,
    ):
        app.register_blueprint(blueprint)
    return app


app = create_app()

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    use_reloader = os.environ.get("FLASK_RELOAD", "1") == "1" and not os.environ.get("RENDER")
    debug_mode = os.environ.get("FLASK_DEBUG", "0") == "1"
    print(f" * Serving LIMS Backend via Flask on http://0.0.0.0:{port} (reloader={use_reloader})")
    app.run(
        host="0.0.0.0",
        port=port,
        debug=debug_mode,
        use_reloader=use_reloader,
        exclude_patterns=["*site-packages*", "*__pycache__*", "*.sqlite*", "*.db"],
        threaded=True,
    )
