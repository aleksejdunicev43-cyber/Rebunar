import sqlite3
import tempfile
import unittest
from pathlib import Path

from flask import Flask, jsonify

from security import init_security_tables, register_security


class SecurityTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "security-test.db"
        self.app = Flask(__name__)
        self.app.secret_key = "security-test-secret"
        self.app.config["SECURITY_RATE_LIMITS"] = {
            "/api/write": (2, 60),
        }

        def connect():
            return sqlite3.connect(self.db_path)

        self.connect = connect
        init_security_tables(connect)
        register_security(self.app, connect)

        @self.app.post("/api/write")
        def write():
            return jsonify({"ok": True}), 200

        self.client = self.app.test_client()

    def tearDown(self):
        self.temp_dir.cleanup()

    def csrf_token(self):
        response = self.client.get("/api/auth/csrf")
        self.assertEqual(response.status_code, 200)
        return response.get_json()["csrf_token"]

    def test_security_response_headers_are_present(self):
        response = self.client.get("/api/auth/csrf")
        self.assertEqual(response.headers.get("X-Content-Type-Options"), "nosniff")
        self.assertEqual(response.headers.get("X-Frame-Options"), "SAMEORIGIN")
        self.assertEqual(
            response.headers.get("Referrer-Policy"),
            "strict-origin-when-cross-origin",
        )

    def test_unsafe_api_request_requires_csrf_token(self):
        response = self.client.post("/api/write", json={})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()["error"], "Недействительный CSRF-токен")

    def test_valid_csrf_token_allows_unsafe_api_request(self):
        token = self.csrf_token()
        response = self.client.post(
            "/api/write",
            json={},
            headers={"X-CSRF-Token": token},
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.get_json()["ok"])

    def test_rate_limit_returns_429_after_configured_attempts(self):
        token = self.csrf_token()
        headers = {"X-CSRF-Token": token}

        first = self.client.post("/api/write", json={}, headers=headers)
        second = self.client.post("/api/write", json={}, headers=headers)
        third = self.client.post("/api/write", json={}, headers=headers)

        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 200)
        self.assertEqual(third.status_code, 429)
        self.assertIn("Retry-After", third.headers)

    def test_csrf_endpoint_returns_same_token_for_current_session(self):
        first = self.csrf_token()
        second = self.csrf_token()
        self.assertEqual(first, second)

    def test_rate_limit_storage_uses_hashed_client_identifier(self):
        token = self.csrf_token()
        self.client.post(
            "/api/write",
            json={},
            headers={"X-CSRF-Token": token},
        )

        with self.connect() as con:
            client_key = con.execute(
                "SELECT client_key FROM security_rate_limit_events LIMIT 1"
            ).fetchone()[0]

        self.assertEqual(len(client_key), 64)
        self.assertNotEqual(client_key, "127.0.0.1")


if __name__ == "__main__":
    unittest.main()
