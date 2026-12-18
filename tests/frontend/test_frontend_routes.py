import tempfile
import unittest
from pathlib import Path

from flask import Flask

from frontend_routes import register_frontend_routes


class FrontendRoutesTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.base = Path(self.temp_dir.name)
        self.frontend_dir = self.base / "frontend"
        self.frontend_dir.mkdir()
        self.app = Flask(__name__)
        register_frontend_routes(self.app, self.base)
        self.client = self.app.test_client()

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_root_keeps_legacy_entry_available(self):
        (self.base / "index.html").write_text("legacy frontend", encoding="utf-8")
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_data(as_text=True), "legacy frontend")

    def test_new_route_serves_source_entry_when_build_is_absent(self):
        (self.frontend_dir / "index.html").write_text("source frontend", encoding="utf-8")
        response = self.client.get("/new")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_data(as_text=True), "source frontend")

    def test_new_route_prefers_production_build(self):
        build_dir = self.frontend_dir / "build"
        build_dir.mkdir()
        (self.frontend_dir / "index.html").write_text("source frontend", encoding="utf-8")
        (build_dir / "index.html").write_text("built frontend", encoding="utf-8")
        response = self.client.get("/new")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_data(as_text=True), "built frontend")


if __name__ == "__main__":
    unittest.main()
