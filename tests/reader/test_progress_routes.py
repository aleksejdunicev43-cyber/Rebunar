import sqlite3
import tempfile
import unittest
from pathlib import Path

from flask import Flask

from reader_progress_routes import register_reader_progress_routes


class ReaderProgressRoutesTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "reader-progress-test.db"
        self.app = Flask(__name__)
        self.app.secret_key = "reader-progress-test-secret"

        def connect():
            return sqlite3.connect(self.db_path)

        def ensure_reader_tables():
            with connect() as con:
                con.executescript("""
                    CREATE TABLE IF NOT EXISTS reader_works (
                        id INTEGER PRIMARY KEY,
                        author_id INTEGER NOT NULL,
                        title TEXT NOT NULL,
                        status TEXT NOT NULL
                    );
                    CREATE TABLE IF NOT EXISTS reader_chapters (
                        id INTEGER PRIMARY KEY,
                        work_id INTEGER NOT NULL,
                        chapter_number INTEGER NOT NULL,
                        title TEXT NOT NULL,
                        status TEXT NOT NULL
                    );
                    CREATE TABLE IF NOT EXISTS reader_progress (
                        user_id INTEGER NOT NULL,
                        work_id INTEGER NOT NULL,
                        chapter_id INTEGER NOT NULL,
                        is_read INTEGER NOT NULL DEFAULT 0,
                        is_favorite INTEGER NOT NULL DEFAULT 0,
                        position INTEGER NOT NULL DEFAULT 0,
                        updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
                        PRIMARY KEY(user_id, chapter_id)
                    );
                """)

        self.connect = connect
        ensure_reader_tables()
        with connect() as con:
            con.executemany(
                "INSERT INTO reader_works (id, author_id, title, status) VALUES (?, ?, ?, ?)",
                [
                    (10, 7, "Published work", "published"),
                    (11, 7, "Draft work", "draft"),
                ],
            )
            con.executemany(
                """INSERT INTO reader_chapters
                   (id, work_id, chapter_number, title, status) VALUES (?, ?, ?, ?, ?)""",
                [
                    (100, 10, 1, "Published chapter", "published"),
                    (101, 10, 2, "Draft chapter", "draft"),
                    (102, 11, 1, "Chapter in draft work", "published"),
                ],
            )

        register_reader_progress_routes(self.app, connect, ensure_reader_tables)
        self.client = self.app.test_client()

    def tearDown(self):
        self.temp_dir.cleanup()

    def login_as(self, user_id):
        with self.client.session_transaction() as session:
            session["user_id"] = user_id

    def test_progress_requires_login_for_read_and_write(self):
        self.assertEqual(self.client.get("/api/reader/works/10/progress").status_code, 401)
        self.assertEqual(
            self.client.post("/api/reader/chapters/100/progress", json={"is_read": True}).status_code,
            401,
        )

    def test_progress_is_isolated_between_users(self):
        self.login_as(1)
        response = self.client.post(
            "/api/reader/chapters/100/progress",
            json={"is_read": True, "is_favorite": True},
        )
        self.assertEqual(response.status_code, 200)

        self.login_as(2)
        response = self.client.get("/api/reader/works/10/progress")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), [])

        self.login_as(1)
        response = self.client.get("/api/reader/works/10/progress")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.get_json(),
            [{"chapter_id": 100, "is_read": True, "is_favorite": True, "position": 0}],
        )

    def test_partial_update_preserves_other_progress_flag(self):
        self.login_as(1)
        self.client.post(
            "/api/reader/chapters/100/progress",
            json={"is_read": True, "is_favorite": True},
        )
        response = self.client.post(
            "/api/reader/chapters/100/progress",
            json={"is_favorite": False},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.get_json(),
            {"chapter_id": 100, "is_read": True, "is_favorite": False, "position": 0},
        )

    def test_progress_rejects_draft_chapter_and_draft_work(self):
        self.login_as(1)
        for chapter_id in (101, 102, 999):
            with self.subTest(chapter_id=chapter_id):
                response = self.client.post(
                    f"/api/reader/chapters/{chapter_id}/progress",
                    json={"is_read": True},
                )
                self.assertEqual(response.status_code, 404)

    def test_reading_position_is_saved_and_restored_in_progress(self):
        self.login_as(1)
        response = self.client.post(
            "/api/reader/chapters/100/progress",
            json={"position": 1840},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["position"], 1840)

        response = self.client.get("/api/reader/works/10/progress")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()[0]["position"], 1840)

        response = self.client.post(
            "/api/reader/chapters/100/progress",
            json={"is_read": True},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["position"], 1840)

    def test_reading_position_rejects_invalid_values(self):
        self.login_as(1)
        for position in (-1, 10_000_001, 1.5, True, "500"):
            with self.subTest(position=position):
                response = self.client.post(
                    "/api/reader/chapters/100/progress",
                    json={"position": position},
                )
                self.assertEqual(response.status_code, 400)

    def test_repeated_updates_upsert_one_row(self):
        self.login_as(1)
        for is_read in (True, False, True):
            response = self.client.post(
                "/api/reader/chapters/100/progress",
                json={"is_read": is_read},
            )
            self.assertEqual(response.status_code, 200)

        with self.connect() as con:
            rows = con.execute(
                "SELECT user_id, chapter_id, is_read FROM reader_progress"
            ).fetchall()
        self.assertEqual(rows, [(1, 100, 1)])


if __name__ == "__main__":
    unittest.main()
