"""Application factory for the modular local LIMS API."""
import os
import re
from datetime import timedelta
from flask import Flask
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

    # Session & Security Configuration
    app.secret_key = os.environ.get(
        "FLASK_SECRET_KEY", "lims-security-session-key-dev-wal-2026-local"
    )
    app.config.update(
        SESSION_COOKIE_NAME="lims_session",
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE=cookie_samesite,
        SESSION_COOKIE_SECURE=cookie_secure,
        PERMANENT_SESSION_LIFETIME=timedelta(days=7),
    )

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
        health_bp, auth_bp, patients_bp, tests_bp,
        registrations_bp, orders_bp, diagnosis_bp,
        doctors_bp, settings_bp,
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
