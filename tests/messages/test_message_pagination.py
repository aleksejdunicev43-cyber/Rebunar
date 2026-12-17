import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import server


class MessagePaginationTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "messages.db"

        def connect():
            return sqlite3.connect(self.db_path)

        self.connect = connect
        with connect() as con:
            con.executescript("""
                CREATE TABLE users (
                    id INTEGER PRIMARY KEY,
                    username TEXT NOT NULL,
                    display_name TEXT,
                    avatar TEXT
                );
                CREATE TABLE messages (
                    id INTEGER PRIMARY KEY,
                    sender_id INTEGER NOT NULL,
                    receiver_id INTEGER NOT NULL,
                    text TEXT NOT NULL,
                    created_at TEXT,
                    image_path TEXT,
                    audio_path TEXT,
                    poll_id INTEGER,
                    reply_to_id INTEGER,
                    video_path TEXT
                );
                CREATE TABLE hidden_messages (
                    user_id INTEGER NOT NULL,
                    message_id INTEGER NOT NULL
                );
                CREATE TABLE message_reactions (
                    id INTEGER PRIMARY KEY,
                    message_id INTEGER NOT NULL,
                    emoji TEXT NOT NULL,
                    user_id INTEGER NOT NULL,
                    created_at TEXT
                );
                INSERT INTO users (id, username, display_name, avatar)
                    VALUES (1, 'alice', 'Alice', ''), (2, 'bob', 'Bob', '');
            """)
            con.executemany(
                """
                INSERT INTO messages
                    (id, sender_id, receiver_id, text, created_at)
                VALUES (?, 1, 2, ?, ?)
                """,
                [
                    (message_id, f"message {message_id}", f"2026-12-17 00:{message_id % 60:02d}:00")
                    for message_id in range(1, 121)
                ],
            )

        self.previous_secure_setting = server.app.config.get("SESSION_COOKIE_SECURE")
        server.app.config["SESSION_COOKIE_SECURE"] = False
        self.client = server.app.test_client()
        self.client_context = patch.object(server, "connect", self.connect)
        self.client_context.start()
        with self.client.session_transaction() as session:
            session["user_id"] = 1

    def tearDown(self):
        self.client_context.stop()
        server.app.config["SESSION_COOKIE_SECURE"] = self.previous_secure_setting
        self.temp_dir.cleanup()

    def get_history(self, query=""):
        return self.client.get("/api/messages/history?chat_with_id=2" + query)

    def test_default_history_returns_latest_50_and_indicates_older_page(self):
        response = self.get_history()
        self.assertEqual(response.status_code, 200)
        data = response.get_json()
        self.assertEqual(len(data["messages"]), 50)
        self.assertEqual(data["messages"][0]["id"], 71)
        self.assertEqual(data["messages"][-1]["id"], 120)
        self.assertTrue(data["has_more"])
        self.assertEqual(data["next_before_id"], 71)

    def test_before_id_returns_older_messages_in_chronological_order(self):
        response = self.get_history("&before_id=71&limit=50")
        self.assertEqual(response.status_code, 200)
        data = response.get_json()
        self.assertEqual([item["id"] for item in data["messages"]], list(range(21, 71)))
        self.assertTrue(data["has_more"])
        self.assertEqual(data["next_before_id"], 21)

    def test_last_page_reports_no_more_messages(self):
        response = self.get_history("&before_id=21&limit=50")
        self.assertEqual(response.status_code, 200)
        data = response.get_json()
        self.assertEqual([item["id"] for item in data["messages"]], list(range(1, 21)))
        self.assertFalse(data["has_more"])
        self.assertEqual(data["next_before_id"], 1)

    def test_limit_is_capped_at_100(self):
        response = self.get_history("&limit=500")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.get_json()["messages"]), 100)

    def test_invalid_pagination_parameters_are_rejected(self):
        for query in ("&limit=0", "&limit=abc", "&before_id=-1"):
            with self.subTest(query=query):
                response = self.get_history(query)
                self.assertEqual(response.status_code, 400)


if __name__ == "__main__":
    unittest.main()
