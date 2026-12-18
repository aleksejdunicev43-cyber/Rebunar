import sqlite3
import tempfile
import unittest
from pathlib import Path

from flask import Flask

from reader_helpers import reader_work_dict
from reader_public_routes import register_reader_public_routes


class ReaderPublicRoutesTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "reader-public-test.db"
        self.app = Flask(__name__)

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
                        description TEXT NOT NULL DEFAULT '',
                        category TEXT NOT NULL,
                        cover_path TEXT,
                        status TEXT NOT NULL,
                        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                        updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
                        published_at TEXT
                    );
                    CREATE TABLE IF NOT EXISTS reader_chapters (
                        id INTEGER PRIMARY KEY,
                        work_id INTEGER NOT NULL,
                        chapter_number INTEGER NOT NULL,
                        title TEXT NOT NULL,
                        content TEXT NOT NULL DEFAULT '',
                        status TEXT NOT NULL,
                        published_at TEXT
                    );
                    CREATE TABLE IF NOT EXISTS reader_pages (
                        id INTEGER PRIMARY KEY,
                        chapter_id INTEGER NOT NULL,
                        page_number INTEGER NOT NULL,
                        image_path TEXT NOT NULL
                    );
                """)

        self.connect = connect
        ensure_reader_tables()
        with connect() as con:
            con.executemany(
                "INSERT INTO users (id, username, display_name) VALUES (?, ?, ?)",
                [(1, "author-one", "Author One"), (2, "author-two", "Author Two")],
            )
            con.executemany("""
                INSERT INTO reader_works
                    (id, author_id, title, description, category, cover_path, status)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            """, [
                (10, 1, "Published work", "Public description", "novel", "cover.jpg", "published"),
                (11, 1, "Draft work", "Private description", "novel", None, "draft"),
                (12, 2, "Another author's draft", "Private", "webtoon", None, "draft"),
            ])
            con.executemany("""
                INSERT INTO reader_chapters
                    (id, work_id, chapter_number, title, content, status)
                VALUES (?, ?, ?, ?, ?, ?)
            """, [
                (100, 10, 1, "Published chapter", "Public text", "published"),
                (101, 10, 2, "Draft chapter", "Private text", "draft"),
                (102, 11, 1, "Chapter in draft work", "Private text", "published"),
                (103, 12, 1, "Another author's chapter", "Private text", "draft"),
            ])
            con.execute(
                "INSERT INTO reader_pages (chapter_id, page_number, image_path) VALUES (100, 1, 'page-1.jpg')"
            )

        register_reader_public_routes(self.app, connect, ensure_reader_tables, reader_work_dict)
        self.client = self.app.test_client()

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_catalog_contains_only_published_works(self):
        response = self.client.get("/api/reader/works")
        self.assertEqual(response.status_code, 200)
        works = response.get_json()
        self.assertEqual([work["id"] for work in works], [10])
        self.assertNotIn("Private description", str(works))
        self.assertNotIn("Another author's draft", str(works))

    def test_draft_work_is_hidden_from_direct_routes(self):
        self.assertEqual(self.client.get("/api/reader/works/11").status_code, 404)
        self.assertEqual(self.client.get("/api/reader/works/11/chapters").status_code, 404)

    def test_other_authors_draft_is_hidden(self):
        self.assertEqual(self.client.get("/api/reader/works/12").status_code, 404)
        self.assertEqual(self.client.get("/api/reader/chapters/103").status_code, 404)

    def test_chapter_list_contains_only_published_chapters(self):
        response = self.client.get("/api/reader/works/10/chapters")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([chapter["id"] for chapter in response.get_json()], [100])

    def test_draft_chapter_is_hidden_from_direct_route(self):
        response = self.client.get("/api/reader/chapters/101")
        self.assertEqual(response.status_code, 404)

    def test_published_chapter_under_draft_work_is_hidden(self):
        response = self.client.get("/api/reader/chapters/102")
        self.assertEqual(response.status_code, 404)

    def test_published_chapter_content_and_pages_remain_available(self):
        response = self.client.get("/api/reader/chapters/100")
        self.assertEqual(response.status_code, 200)
        payload = response.get_json()
        self.assertEqual(payload["content"], "Public text")
        self.assertEqual(payload["pages"], ["/reader-media/page-1.jpg"])


if __name__ == "__main__":
    unittest.main()
