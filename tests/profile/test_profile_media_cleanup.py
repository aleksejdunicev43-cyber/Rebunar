import io
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import server


class ProfileMediaCleanupTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.root = Path(self.temp_dir.name)
        self.db_path = self.root / "profiles.db"

        def connect():
            return sqlite3.connect(self.db_path)

        self.connect = connect
        with connect() as con:
            con.execute("""
                CREATE TABLE users (
                    id INTEGER PRIMARY KEY,
                    username TEXT NOT NULL,
                    avatar TEXT,
                    profile_cover TEXT
                )
            """)

        self.previous_base = server.BASE
        self.previous_secure_setting = server.app.config.get("SESSION_COOKIE_SECURE")
        server.BASE = self.root
        server.app.config["SESSION_COOKIE_SECURE"] = False
        self.client = server.app.test_client()
        self.client_context = patch.object(server, "connect", self.connect)
        self.client_context.start()
        with self.client.session_transaction() as session:
            session["user_id"] = 1
        self.client.get("/api/auth/csrf")
        csrf_response = self.client.get("/api/auth/csrf")
        self.csrf_token = csrf_response.get_json()["csrf_token"]

    def tearDown(self):
        self.client_context.stop()
        server.BASE = self.previous_base
        server.app.config["SESSION_COOKIE_SECURE"] = self.previous_secure_setting
        self.temp_dir.cleanup()

    def insert_user(self, avatar=None, cover=None, user_id=1):
        with self.connect() as con:
            con.execute(
                "INSERT INTO users (id, username, avatar, profile_cover) VALUES (?, ?, ?, ?)",
                (user_id, f"user{user_id}", avatar, cover),
            )

    def upload(self, endpoint, field, content, filename):
        return self.client.post(
            endpoint,
            data={field: (io.BytesIO(content), filename)},
            headers={"X-CSRF-Token": self.csrf_token},
            content_type="multipart/form-data",
        )

    def test_replaced_avatar_is_removed_after_database_update(self):
        old_url = "/uploads/avatars/old-avatar.jpg"
        old_file = self.root / "uploads" / "avatars" / "old-avatar.jpg"
        old_file.parent.mkdir(parents=True)
        old_file.write_bytes(b"old")
        self.insert_user(avatar=old_url)

        response = self.upload(
            "/api/profile/avatar", "avatar", b"\xff\xd8\xffnew-image", "new.jpg"
        )

        self.assertEqual(response.status_code, 200)
        self.assertFalse(old_file.exists())
        new_url = response.get_json()["avatar"]
        self.assertTrue((self.root / new_url.lstrip("/")).is_file())

    def test_shared_avatar_file_is_not_removed(self):
        old_url = "/uploads/avatars/shared-avatar.jpg"
        old_file = self.root / "uploads" / "avatars" / "shared-avatar.jpg"
        old_file.parent.mkdir(parents=True)
        old_file.write_bytes(b"shared")
        self.insert_user(avatar=old_url, user_id=1)
        self.insert_user(avatar=old_url, user_id=2)

        response = self.upload(
            "/api/profile/avatar", "avatar", b"\xff\xd8\xffnew-image", "new.jpg"
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(old_file.exists())

    def test_replaced_cover_is_removed_after_database_update(self):
        old_url = "/uploads/profile-covers/old-cover.png"
        old_file = self.root / "uploads" / "profile_covers" / "old-cover.png"
        old_file.parent.mkdir(parents=True)
        old_file.write_bytes(b"old")
        self.insert_user(cover=old_url)

        response = self.upload(
            "/api/profile/cover", "cover", b"\x89PNG\r\n\x1a\nnew-image", "new.png"
        )

        self.assertEqual(response.status_code, 200)
        self.assertFalse(old_file.exists())
        new_url = response.get_json()["profile_cover"]
        self.assertTrue((self.root / new_url.replace("/uploads/profile-covers/", "uploads/profile_covers/")).is_file())

    def test_external_or_unexpected_paths_are_never_removed(self):
        external = "https://example.com/avatar.jpg"
        self.assertFalse(server.remove_replaced_profile_media(external, "avatar"))
        traversal = "/uploads/avatars/../private.jpg"
        self.assertFalse(server.remove_replaced_profile_media(traversal, "avatar"))


if __name__ == "__main__":
    unittest.main()
