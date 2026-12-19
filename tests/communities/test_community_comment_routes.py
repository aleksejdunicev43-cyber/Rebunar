import sqlite3
import tempfile
import unittest
from pathlib import Path

from flask import Flask

from community_comment_routes import register_community_comment_routes


class CommunityCommentRoutesTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "comments.db"
        self.app = Flask(__name__)
        self.app.secret_key = "comment-test-secret"

        def connect():
            return sqlite3.connect(self.db_path)

        with connect() as con:
            con.executescript("""
                CREATE TABLE users (
                    id INTEGER PRIMARY KEY,
                    username TEXT NOT NULL,
                    avatar TEXT
                );
                CREATE TABLE posts (
                    id INTEGER PRIMARY KEY,
                    title TEXT NOT NULL,
                    body TEXT NOT NULL
                );
                INSERT INTO users (id, username) VALUES (1, 'author'), (2, 'other');
                INSERT INTO posts (id, title, body) VALUES (10, 'Пост', 'Текст');
            """)

        register_community_comment_routes(self.app, connect)
        self.client = self.app.test_client()

    def tearDown(self):
        self.temp_dir.cleanup()

    def sign_in(self, user_id=1, username="author"):
        with self.client.session_transaction() as session:
            session["user_id"] = user_id
            session["username"] = username

    def test_comments_are_public_and_empty_for_new_post(self):
        response = self.client.get("/api/posts/10/comments")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["comments"], [])

    def test_comment_creation_requires_login_and_rejects_empty_text(self):
        self.assertEqual(
            self.client.post("/api/posts/10/comments", json={"text": "hello"}).status_code,
            401
        )
        self.sign_in()
        self.assertEqual(
            self.client.post("/api/posts/10/comments", json={"text": "  "}).status_code,
            400
        )

    def test_create_edit_and_delete_own_comment(self):
        self.sign_in()
        created = self.client.post("/api/posts/10/comments", json={"text": "Первый комментарий"})
        self.assertEqual(created.status_code, 201)
        comment_id = created.get_json()["id"]
        self.assertTrue(created.get_json()["is_owner"])

        updated = self.client.put(
            f"/api/comments/{comment_id}", json={"text": "Исправленный комментарий"}
        )
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.get_json()["body"], "Исправленный комментарий")
        self.assertIsNotNone(updated.get_json()["updated_at"])

        deleted = self.client.delete(f"/api/comments/{comment_id}")
        self.assertEqual(deleted.status_code, 200)
        self.assertTrue(deleted.get_json()["deleted"])
        self.assertEqual(self.client.get("/api/posts/10/comments").get_json()["comments"], [])

    def test_other_user_cannot_edit_or_delete_comment(self):
        self.sign_in()
        created = self.client.post("/api/posts/10/comments", json={"text": "Мой комментарий"})
        comment_id = created.get_json()["id"]
        self.sign_in(2, "other")
        self.assertEqual(
            self.client.put(f"/api/comments/{comment_id}", json={"text": "Подмена"}).status_code,
            403
        )
        self.assertEqual(self.client.delete(f"/api/comments/{comment_id}").status_code, 403)

    def test_unknown_post_and_comment_return_not_found(self):
        self.sign_in()
        self.assertEqual(self.client.get("/api/posts/999/comments").status_code, 404)
        self.assertEqual(
            self.client.post("/api/posts/999/comments", json={"text": "Текст"}).status_code,
            404
        )
        self.assertEqual(
            self.client.put("/api/comments/999", json={"text": "Текст"}).status_code,
            404
        )
        self.assertEqual(self.client.delete("/api/comments/999").status_code, 404)

    def test_comment_length_is_bounded(self):
        self.sign_in()
        response = self.client.post("/api/posts/10/comments", json={"text": "x" * 3001})
        self.assertEqual(response.status_code, 413)

    def test_comment_feed_supports_bounded_keyset_pagination(self):
        self.sign_in()
        for index in range(5):
            self.client.post("/api/posts/10/comments", json={"text": f"Комментарий {index}"})
        first = self.client.get("/api/posts/10/comments?limit=2").get_json()
        self.assertEqual(len(first["comments"]), 2)
        self.assertTrue(first["has_more"])
        second = self.client.get(
            f"/api/posts/10/comments?limit=2&before_id={first['next_before_id']}"
        ).get_json()
        self.assertEqual(len(second["comments"]), 2)
        self.assertNotEqual(first["comments"][0]["id"], second["comments"][0]["id"])

    def test_comment_rate_limit(self):
        self.sign_in()
        for index in range(5):
            response = self.client.post(
                "/api/posts/10/comments", json={"text": f"Комментарий {index}"}
            )
            self.assertEqual(response.status_code, 201)
        blocked = self.client.post("/api/posts/10/comments", json={"text": "Шестой"})
        self.assertEqual(blocked.status_code, 429)


if __name__ == "__main__":
    unittest.main()
