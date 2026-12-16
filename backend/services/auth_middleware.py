"""
Authentication Middleware & Decorators for route protection.
"""
from functools import wraps
import threading
import time
from flask import current_app, g, session
from database import get_db
from services.common import api_error
from services.auth_service import get_user_by_id

_USER_CACHE_TTL_SECONDS = 30.0
_user_cache = {}
_user_cache_lock = threading.Lock()


def invalidate_user_cache(lab_id=None, user_id=None):
    """Evict cached user entries after profile or lab metadata updates."""
    with _user_cache_lock:
        if user_id is not None:
            _user_cache.pop(user_id, None)
        elif lab_id is not None:
            for uid in [k for k, v in _user_cache.items() if (v[1] or {}).get("lab_id") == lab_id]:
                _user_cache.pop(uid, None)
        else:
            _user_cache.clear()


def get_current_user():
    """Retrieve and cache the current authenticated user in Flask's g context (+ 30s TTL cache)."""
    if "current_user" in g:
        return g.current_user

    user_id = session.get("user_id")
    if not user_id:
        g.current_user = None
        return None

    use_ttl_cache = not bool(current_app and current_app.testing)
    now = time.monotonic()
    if use_ttl_cache:
        with _user_cache_lock:
            cached = _user_cache.get(user_id)
            if cached and (now - cached[0]) < _USER_CACHE_TTL_SECONDS:
                g.current_user = cached[1]
                return cached[1]

    db = get_db()
    user = get_user_by_id(db, user_id)
    if use_ttl_cache and user is not None:
        with _user_cache_lock:
            _user_cache[user_id] = (now, user)
    g.current_user = user
    return user


def login_required(f):
    """Decorator ensuring that the endpoint request has a valid active session."""
    @wraps(f)
    def decorated_function(*args, **kwargs):
        user = get_current_user()
        if not user:
            return api_error("Authentication required. Please sign in.", 401)
        return f(*args, **kwargs)
    return decorated_function


def role_required(allowed_roles):
    """Decorator factory restricting access to users with specified roles."""
    if isinstance(allowed_roles, str):
        allowed_roles = [allowed_roles]

    def decorator(f):
        @wraps(f)
        def decorated_function(*args, **kwargs):
            user = get_current_user()
            if not user:
                return api_error("Authentication required. Please sign in.", 401)
            if user["role"] not in allowed_roles and user["role"] != "developer":
                return api_error("Access denied. Insufficient permissions.", 403)
            return f(*args, **kwargs)
        return decorated_function
    return decorator
