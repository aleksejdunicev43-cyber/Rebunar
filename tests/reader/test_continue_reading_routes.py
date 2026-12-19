import sqlite3
import tempfile
import unittest
from pathlib import Path

from flask import Flask

from reader_progress_routes import register_reader_progress_routes


class ReaderContinueReadingRoutesTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "continue-reading-test.db"
        self.app = Flask(__name__)
        self.app.secret_key = "continue-reading-test-secret"

        def connect():
            return sqlite3.connect(self.db_path)

        def ensure_reader_tables():
            with connect() as con:
                con.executescript("""
                    CREATE TABLE IF NOT EXISTS users (
                        id INTEGER PRIMARY KEY,
                        username TEXT NOT NULL,
                        display_name TEXT
                    );
                    CREATE TABLE IF NOT EXISTS reader_works (
                        id INTEGER PRIMARY KEY,
                        author_id INTEGER NOT NULL,
                        title TEXT NOT NULL,
                        category TEXT NOT NULL,
                        cover_path TEXT,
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
                "INSERT INTO users (id, username, display_name) VALUES (?, ?, ?)",
                [(7, "author", "Author Display")],
            )
            con.executemany(
                """INSERT INTO reader_works
                   (id, author_id, title, category, cover_path, status)
                   VALUES (?, ?, ?, ?, ?, ?)""",
                [
                    (10, 7, "Published novel", "novel", "/reader-media/cover.jpg", "published"),
                    (11, 7, "Draft work", "webtoon", "", "draft"),
                ],
            )
            con.executemany(
                """INSERT INTO reader_chapters
                   (id, work_id, chapter_number, title, status)
                   VALUES (?, ?, ?, ?, ?)""",
                [
                    (100, 10, 1, "First chapter", "published"),
                    (101, 10, 2, "Second chapter", "published"),
                    (102, 11, 1, "Draft chapter", "published"),
                    (103, 10, 3, "Unpublished chapter", "draft"),
                ],
            )
            con.executemany(
                """INSERT INTO reader_progress
                   (user_id, work_id, chapter_id, position, updated_at)
                   VALUES (?, ?, ?, ?, ?)""",
                [
                    (1, 10, 100, 1250, "2026-12-18 10:00:00"),
                    (1, 10, 101, 250, "2026-12-18 11:00:00"),
                    (1, 11, 102, 300, "2026-12-18 12:00:00"),
                    (1, 10, 103, 400, "2026-12-18 13:00:00"),
                    (2, 10, 101, 999, "2026-12-18 14:00:00"),
                ],
            )

        register_reader_progress_routes(self.app, connect, ensure_reader_tables)
        self.client = self.app.test_client()

    def tearDown(self):
        self.temp_dir.cleanup()

    def login_as(self, user_id):
        with self.client.session_transaction() as session:
            session["user_id"] = user_id

    def test_continue_reading_requires_login(self):
        response = self.client.get("/api/reader/continue")
        self.assertEqual(response.status_code, 401)

    def test_continue_reading_is_private_and_only_returns_published_content(self):
        self.login_as(1)
        response = self.client.get("/api/reader/continue")
        self.assertEqual(response.status_code, 200)
        items = response.get_json()
        self.assertEqual(len(items), 2)
        self.assertEqual(items[0]["chapter_id"], 101)
        self.assertEqual(items[0]["position"], 250)
        self.assertEqual(items[0]["work_title"], "Published novel")
        self.assertEqual(items[0]["author_name"], "Author Display")
        self.assertEqual(items[1]["chapter_id"], 100)
        self.assertNotIn(102, [item["chapter_id"] for item in items])
        self.assertNotIn(103, [item["chapter_id"] for item in items])

        self.login_as(2)
        response = self.client.get("/api/reader/continue")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()[0]["position"], 999)
        self.assertEqual(len(response.get_json()), 1)

    def test_continue_reading_returns_empty_list_without_progress(self):
        self.login_as(3)
        response = self.client.get("/api/reader/continue")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), [])


if __name__ == "__main__":
    unittest.main()
