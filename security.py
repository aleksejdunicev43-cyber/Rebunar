import hashlib
import hmac
import secrets
import time

from flask import jsonify, request, session


SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}
DEFAULT_RATE_LIMITS = {
    "/api/login": (10, 60),
    "/api/register": (5, 60),
    "/api/security/password": (5, 60),
}


def init_security_tables(connect):
    """Create the small persistent table used by authentication rate limits."""
    with connect() as con:
        con.execute("""
            CREATE TABLE IF NOT EXISTS security_rate_limit_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                action TEXT NOT NULL,
                client_key TEXT NOT NULL,
                created_at INTEGER NOT NULL
            )
        """)
        con.execute("""
            CREATE INDEX IF NOT EXISTS idx_security_rate_limit_lookup
            ON security_rate_limit_events(action, client_key, created_at)
        """)


def register_security(app, connect):
    """Register CSRF protection and persistent per-IP authentication limits."""

    @app.get("/api/auth/csrf")
    def get_csrf_token():
        token = session.get("_csrf_token")
        if not token:
            token = secrets.token_urlsafe(32)
            session["_csrf_token"] = token
        return jsonify({"csrf_token": token}), 200

    @app.before_request
    def protect_api_requests():
        if request.path.startswith("/api/") and request.method not in SAFE_METHODS:
            expected = session.get("_csrf_token", "")
            supplied = request.headers.get("X-CSRF-Token", "")
            if not expected or not supplied or not hmac.compare_digest(expected, supplied):
                return jsonify({"error": "Недействительный CSRF-токен"}), 400

        limits = app.config.get("SECURITY_RATE_LIMITS", DEFAULT_RATE_LIMITS)
        limit_config = limits.get(request.path)
        if request.method not in SAFE_METHODS and limit_config:
            maximum, window_seconds = limit_config
            remote_address = request.remote_addr or "unknown"
            client_key = hmac.new(
                str(app.secret_key).encode("utf-8"),
                remote_address.encode("utf-8"),
                hashlib.sha256,
            ).hexdigest()
            now = int(time.time())
            cutoff = now - int(window_seconds)

            with connect() as con:
                con.execute("BEGIN IMMEDIATE")
                con.execute(
                    "DELETE FROM security_rate_limit_events WHERE created_at <= ?",
                    (now - 86400,),
                )
                count = con.execute(
                    """
                    SELECT COUNT(*)
                    FROM security_rate_limit_events
                    WHERE action = ? AND client_key = ? AND created_at > ?
                    """,
                    (request.path, client_key, cutoff),
                ).fetchone()[0]

                if count >= int(maximum):
                    oldest = con.execute(
                        """
                        SELECT MIN(created_at)
                        FROM security_rate_limit_events
                        WHERE action = ? AND client_key = ? AND created_at > ?
                        """,
                        (request.path, client_key, cutoff),
                    ).fetchone()[0]
                    retry_after = max(1, int(window_seconds) - (now - oldest))
                    response = jsonify({"error": "Слишком много попыток. Попробуй позже."})
                    response.status_code = 429
                    response.headers["Retry-After"] = str(retry_after)
                    return response

                con.execute(
                    """
                    INSERT INTO security_rate_limit_events(action, client_key, created_at)
                    VALUES (?, ?, ?)
                    """,
                    (request.path, client_key, now),
                )

        return None

    @app.after_request
    def apply_security_headers(response):
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")

        if request.path.startswith("/api/"):
            token = session.get("_csrf_token")
            if token:
                response.headers["X-CSRF-Token"] = token
        return response
