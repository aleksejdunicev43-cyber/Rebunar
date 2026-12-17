import os
from datetime import timedelta
from flask import Flask, request, jsonify, send_from_directory, session
import sqlite3
import hashlib
import uuid
import json
import math
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from werkzeug.security import generate_password_hash, check_password_hash
from pathlib import Path
from io import BytesIO
import warnings
from PIL import Image, ImageOps, UnidentifiedImageError

from security import init_security_tables, register_security

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 64 * 1024 * 1024
KEY_FILE = Path(__file__).resolve().parent / ".secret_key"
secret_key = os.environ.get("REBUNAR_SECRET_KEY", "").strip()
if not secret_key:
    if not KEY_FILE.exists():
        import secrets
        KEY_FILE.write_text(secrets.token_hex(32))
    secret_key = KEY_FILE.read_text().strip()
    try:
        KEY_FILE.chmod(0o600)
    except OSError:
        app.logger.warning("Could not restrict permissions on .secret_key")
app.secret_key = secret_key
cookie_secure_default = "0" if __name__ == "__main__" else "1"
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SECURE=os.environ.get("REBUNAR_COOKIE_SECURE", cookie_secure_default) != "0",
    SESSION_COOKIE_SAMESITE="Lax",
    PERMANENT_SESSION_LIFETIME=timedelta(days=7),
)
BASE = Path(__file__).resolve().parent
DB = BASE / "rebunar.db"

def connect():
    return sqlite3.connect(DB)


register_security(app, connect)


from metrics_routes import register_metrics_routes

register_metrics_routes(app, connect)

from community_routes import register_community_routes

register_community_routes(app, connect, BASE)

from static_routes import register_static_routes

register_static_routes(app, BASE)

from matrix_routes import register_matrix_routes

register_matrix_routes(app, connect)

from frontend_routes import register_frontend_routes

register_frontend_routes(app, BASE)

from home_settings_routes import register_home_settings_routes

register_home_settings_routes(app, connect, BASE)



@app.after_request
def disable_api_caching(response):
    # Authentication state must always be fetched from the server.
    # In particular, a stale cached /api/me response must never restore
    # a previously authenticated UI after logout.
    if request.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
    return response


def get_messages_time_column(con):
    columns = {row[1] for row in con.execute("PRAGMA table_info(messages)")}
    if "created_at" in columns:
        return "created_at"
    if "timestamp" in columns:
        return "timestamp"
    raise RuntimeError("В таблице messages нет столбца времени")

def init_db():
    with connect() as con:
        con.execute("""
            CREATE TABLE IF NOT EXISTS posts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                body TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
        """)

        con.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE,
                password TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
        """)

        user_columns = {row[1] for row in con.execute("PRAGMA table_info(users)")}
        if "profile_cover" not in user_columns:
            con.execute("ALTER TABLE users ADD COLUMN profile_cover TEXT")


        con.execute("""
            CREATE TABLE IF NOT EXISTS profile_progress (
                user_id INTEGER PRIMARY KEY,
                xp INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(user_id) REFERENCES users(id)
            )
        """)

        # Legacy avatar-frame data is intentionally preserved.
        # Schema cleanup must run as an explicit, backed-up migration rather than
        # during application startup, so deploying code cannot delete user data.
        con.execute("""
            CREATE TABLE IF NOT EXISTS communities (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                slug TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT ''
            )
        """)

        con.execute("""
            CREATE TABLE IF NOT EXISTS memberships (
                user_id INTEGER NOT NULL,
                community_id INTEGER NOT NULL,
                UNIQUE(user_id, community_id)
            )
        """)

        con.execute("""
            CREATE TABLE IF NOT EXISTS messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sender_id INTEGER NOT NULL,
                receiver_id INTEGER NOT NULL,
                text TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
        """)

        con.execute("""
            CREATE INDEX IF NOT EXISTS idx_messages_sender_receiver_id
            ON messages(sender_id, receiver_id, id)
        """)
        con.execute("""
            CREATE INDEX IF NOT EXISTS idx_messages_receiver_sender_id
            ON messages(receiver_id, sender_id, id)
        """)

        con.execute("""
            CREATE TABLE IF NOT EXISTS hidden_chats (
                user_id INTEGER NOT NULL,
                other_user_id INTEGER NOT NULL,
                UNIQUE(user_id, other_user_id)
            )
        """)

        con.execute("""
            CREATE TABLE IF NOT EXISTS matrix_accounts (
                user_id INTEGER PRIMARY KEY,
                matrix_user_id TEXT NOT NULL UNIQUE,
                device_id TEXT,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(user_id) REFERENCES users(id)
            )
        """)

        con.execute("""
            CREATE TABLE IF NOT EXISTS registration_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                registered_at TEXT NOT NULL
            )
        """)

        con.execute("""
            CREATE TABLE IF NOT EXISTS account_count_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                delta INTEGER NOT NULL,
                recorded_at TEXT NOT NULL,
                event_type TEXT NOT NULL
            )
        """)

        con.execute("""
            INSERT INTO account_count_events (delta, recorded_at, event_type)
            SELECT COUNT(*), CURRENT_TIMESTAMP, 'baseline'
            FROM users
            WHERE NOT EXISTS (SELECT 1 FROM account_count_events)
        """)

        con.execute("""
            CREATE TRIGGER IF NOT EXISTS users_count_after_insert
            AFTER INSERT ON users
            BEGIN
                INSERT INTO account_count_events (delta, recorded_at, event_type)
                VALUES (1, CURRENT_TIMESTAMP, 'registration');
            END
        """)

        con.execute("""
            CREATE TRIGGER IF NOT EXISTS users_count_after_delete
            AFTER DELETE ON users
            BEGIN
                INSERT INTO account_count_events (delta, recorded_at, event_type)
                VALUES (-1, CURRENT_TIMESTAMP, 'deletion');
            END
        """)

        con.execute("""
            CREATE TABLE IF NOT EXISTS user_presence (
                presence_id TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                last_seen TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
        """)

        con.execute("""
            CREATE INDEX IF NOT EXISTS idx_presence_last_seen
            ON user_presence(last_seen)
        """)

        con.execute("""
            INSERT INTO registration_events (user_id, registered_at)
            SELECT u.id, COALESCE(u.created_at, CURRENT_TIMESTAMP)
            FROM users AS u
            WHERE NOT EXISTS (
                SELECT 1
                FROM registration_events AS e
                WHERE e.user_id = u.id
            )
        """)

        message_columns = [row[1] for row in con.execute("PRAGMA table_info(messages)")]
        if "image_path" not in message_columns:
            con.execute("ALTER TABLE messages ADD COLUMN image_path TEXT")
        if "audio_path" not in message_columns:
            con.execute("ALTER TABLE messages ADD COLUMN audio_path TEXT")
        if "video_path" not in message_columns:
            con.execute("ALTER TABLE messages ADD COLUMN video_path TEXT")
        if "poll_id" not in message_columns:
            con.execute("ALTER TABLE messages ADD COLUMN poll_id INTEGER")
        if "reply_to_id" not in message_columns:
            con.execute("ALTER TABLE messages ADD COLUMN reply_to_id INTEGER")

        con.execute("""
            CREATE TABLE IF NOT EXISTS message_polls (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sender_id INTEGER NOT NULL,
                receiver_id INTEGER NOT NULL,
                question TEXT NOT NULL,
                multiple_answers INTEGER NOT NULL DEFAULT 0,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
        """)
        con.execute("""
            CREATE TABLE IF NOT EXISTS message_poll_options (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                poll_id INTEGER NOT NULL,
                option_text TEXT NOT NULL
            )
        """)
        con.execute("""
            CREATE TABLE IF NOT EXISTS message_poll_votes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                poll_id INTEGER NOT NULL,
                option_id INTEGER NOT NULL,
                user_id INTEGER NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(poll_id, option_id, user_id)
            )
        """)
        con.execute("CREATE INDEX IF NOT EXISTS idx_message_poll_options_poll ON message_poll_options(poll_id)")
        con.execute("CREATE INDEX IF NOT EXISTS idx_message_poll_votes_poll ON message_poll_votes(poll_id)")
        con.execute("""
            CREATE TABLE IF NOT EXISTS hidden_messages (
                user_id INTEGER NOT NULL,
                message_id INTEGER NOT NULL,
                PRIMARY KEY(user_id, message_id)
            )
        """)
        con.execute("CREATE INDEX IF NOT EXISTS idx_hidden_messages_message ON hidden_messages(message_id)")
        con.execute("""
            CREATE TABLE IF NOT EXISTS message_reactions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                message_id INTEGER NOT NULL,
                user_id INTEGER NOT NULL,
                emoji TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(message_id, user_id)
            )
        """)
        con.execute("CREATE INDEX IF NOT EXISTS idx_message_reactions_message ON message_reactions(message_id)")

        post_columns = [row[1] for row in con.execute("PRAGMA table_info(posts)")]
        if "community_id" not in post_columns:
            con.execute("ALTER TABLE posts ADD COLUMN community_id INTEGER")

        communities = [
            ("indie-games", "Инди-игры", "Независимые игры и новые проекты"),
            ("anime", "Аниме", "Обсуждаем аниме и мангу"),
            ("looking-for-team", "Ищу команду", "Поиск разработчиков и участников команды"),
            ("game-talk", "Обсуждение игр", "Новости, впечатления и игровые дискуссии"),
        ]

        con.executemany(
            "INSERT OR IGNORE INTO communities (slug, name, description) VALUES (?, ?, ?)",
            communities
        )

        columns = [row[1] for row in con.execute("PRAGMA table_info(posts)")]
        if "user_id" not in columns:
            con.execute("ALTER TABLE posts ADD COLUMN user_id INTEGER")

    init_security_tables(connect)


READER_STORAGE = BASE.parent / "reader_uploads"

from reader_media_routes import register_reader_media_routes

register_reader_media_routes(app, READER_STORAGE)

READER_MAX_IMAGE = 8 * 1024 * 1024

def ensure_reader_tables():
    with connect() as con:
        con.execute("""
            CREATE TABLE IF NOT EXISTS reader_works (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                author_id INTEGER NOT NULL,
                title TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                category TEXT NOT NULL CHECK(category IN ('novel', 'webtoon')),
                cover_path TEXT,
                status TEXT NOT NULL DEFAULT 'draft'
                    CHECK(status IN ('draft', 'published', 'hidden')),
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
                published_at TEXT
            )
        """)
        con.execute("""
            CREATE TABLE IF NOT EXISTS reader_chapters (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                work_id INTEGER NOT NULL,
                chapter_number INTEGER NOT NULL,
                title TEXT NOT NULL,
                content TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'draft'
                    CHECK(status IN ('draft', 'published')),
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                published_at TEXT,
                UNIQUE(work_id, chapter_number)
            )
        """)
        con.execute("""
            CREATE TABLE IF NOT EXISTS reader_pages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                chapter_id INTEGER NOT NULL,
                page_number INTEGER NOT NULL,
                image_path TEXT NOT NULL,
                UNIQUE(chapter_id, page_number)
            )
        """)
        con.execute("CREATE INDEX IF NOT EXISTS idx_reader_works_public ON reader_works(status, category, published_at)")
        con.execute("CREATE INDEX IF NOT EXISTS idx_reader_chapters_work ON reader_chapters(work_id, chapter_number)")
        con.execute("""
            CREATE TABLE IF NOT EXISTS reader_progress (
                user_id INTEGER NOT NULL,
                work_id INTEGER NOT NULL,
                chapter_id INTEGER NOT NULL,
                is_read INTEGER NOT NULL DEFAULT 0,
                is_favorite INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY(user_id, chapter_id)
            )
        """)
        con.execute("CREATE INDEX IF NOT EXISTS idx_reader_progress_work ON reader_progress(user_id, work_id)")

        con.execute("""
            CREATE TABLE IF NOT EXISTS reader_library (
                user_id INTEGER NOT NULL,
                work_id INTEGER NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY(user_id, work_id)
            )
        """)


from reader_helpers import reader_user_required, reader_work_dict, remove_reader_media

from reader_public_routes import register_reader_public_routes

register_reader_public_routes(app, connect, ensure_reader_tables, reader_work_dict)

from reader_progress_routes import register_reader_progress_routes

register_reader_progress_routes(app, connect, ensure_reader_tables)


from reader_studio_list_routes import register_reader_studio_list_routes

register_reader_studio_list_routes(
    app, connect, ensure_reader_tables, reader_user_required, reader_work_dict
)


from reader_library_routes import register_reader_library_routes

register_reader_library_routes(
    app, connect, ensure_reader_tables, reader_user_required, reader_work_dict
)


from reader_studio_edit_routes import register_reader_studio_edit_routes

register_reader_studio_edit_routes(app, connect, ensure_reader_tables, reader_user_required)

from reader_studio_pages_routes import register_reader_studio_pages_routes

register_reader_studio_pages_routes(
    app, connect, ensure_reader_tables, reader_user_required,
    READER_STORAGE, remove_reader_media
)


@app.delete("/api/reader/chapters/<int:chapter_id>")
def reader_delete_chapter(chapter_id):
    auth = reader_user_required()
    if auth: return auth
    ensure_reader_tables()
    with connect() as con:
        chapter = con.execute("""
            SELECT c.id
            FROM reader_chapters c
            JOIN reader_works w ON w.id = c.work_id
            WHERE c.id = ? AND w.author_id = ?
        """, (chapter_id, session["user_id"])).fetchone()
        if not chapter:
            return jsonify({"error": "Глава не найдена"}), 404
        media = [row[0] for row in con.execute(
            "SELECT image_path FROM reader_pages WHERE chapter_id = ?",
            (chapter_id,)
        ).fetchall()]
        con.execute("DELETE FROM reader_pages WHERE chapter_id = ?", (chapter_id,))
        con.execute("DELETE FROM reader_chapters WHERE id = ?", (chapter_id,))
    remove_reader_media(media, READER_STORAGE)
    return jsonify({"ok": True})


@app.delete("/api/reader/works/<int:work_id>")
def reader_delete_work(work_id):
    auth = reader_user_required()
    if auth: return auth
    ensure_reader_tables()
    with connect() as con:
        work = con.execute("""
            SELECT cover_path FROM reader_works
            WHERE id = ? AND author_id = ?
        """, (work_id, session["user_id"])).fetchone()
        if not work:
            return jsonify({"error": "Произведение не найдено"}), 404
        media = [work[0]] if work[0] else []
        media.extend(row[0] for row in con.execute("""
            SELECT p.image_path
            FROM reader_pages p
            JOIN reader_chapters c ON c.id = p.chapter_id
            WHERE c.work_id = ?
        """, (work_id,)).fetchall())
        con.execute("""
            DELETE FROM reader_pages
            WHERE chapter_id IN (
                SELECT id FROM reader_chapters WHERE work_id = ?
            )
        """, (work_id,))
        con.execute("DELETE FROM reader_chapters WHERE work_id = ?", (work_id,))
        con.execute("DELETE FROM reader_works WHERE id = ? AND author_id = ?",
                    (work_id, session["user_id"]))
    remove_reader_media(media, READER_STORAGE)
    return jsonify({"ok": True})

@app.post("/api/reader/works")
def reader_create_work():
    auth = reader_user_required()
    if auth: return auth
    ensure_reader_tables()
    data = request.get_json(silent=True) or {}
    title = str(data.get("title", "")).strip()[:160]
    description = str(data.get("description", "")).strip()[:3000]
    category = str(data.get("category", "")).strip()
    if len(title) < 2:
        return jsonify({"error": "Название должно содержать минимум 2 символа"}), 400
    if category not in ("novel", "webtoon"):
        return jsonify({"error": "Выбери тип произведения"}), 400
    with connect() as con:
        cur = con.execute("""
            INSERT INTO reader_works (author_id, title, description, category)
            VALUES (?, ?, ?, ?)
        """, (session["user_id"], title, description, category))
        work_id = cur.lastrowid
    return jsonify({"ok": True, "id": work_id}), 201

@app.post("/api/reader/works/<int:work_id>/cover")
def reader_upload_cover(work_id):
    auth = reader_user_required()
    if auth: return auth
    ensure_reader_tables()
    file = request.files.get("image")
    if not file:
        return jsonify({"error": "Выбери изображение обложки"}), 400
    raw = file.read(READER_MAX_IMAGE + 1)
    if len(raw) > READER_MAX_IMAGE:
        return jsonify({"error": "Обложка должна быть не больше 8 МБ"}), 413
    try:
        image = Image.open(BytesIO(raw))
        image = ImageOps.exif_transpose(image)
        image.load()
        if image.width * image.height > 40000000:
            return jsonify({"error": "Слишком большое разрешение изображения"}), 400
        image.thumbnail((1800, 2400))
        if image.mode not in ("RGB", "RGBA"):
            image = image.convert("RGB")
        folder = READER_STORAGE / "covers"
        folder.mkdir(parents=True, exist_ok=True)
        filename = uuid.uuid4().hex + ".webp"
        image.save(folder / filename, "WEBP", quality=86, method=6)
    except (UnidentifiedImageError, OSError, ValueError):
        return jsonify({"error": "Файл не является корректным изображением"}), 400
    relative = "covers/" + filename
    old_cover_path = None
    try:
        with connect() as con:
            work = con.execute("""
                SELECT cover_path FROM reader_works
                WHERE id = ? AND author_id = ?
            """, (work_id, session["user_id"])).fetchone()
            if not work:
                (folder / filename).unlink(missing_ok=True)
                return jsonify({"error": "Произведение не найдено"}), 404
            old_cover_path = work[0]
            con.execute("""
                UPDATE reader_works SET cover_path = ?, updated_at = CURRENT_TIMESTAMP
                WHERE id = ? AND author_id = ?
            """, ("/reader-media/" + relative, work_id, session["user_id"]))
    except Exception:
        (folder / filename).unlink(missing_ok=True)
        raise
    if old_cover_path:
        remove_reader_media([old_cover_path], READER_STORAGE)
    return jsonify({"ok": True, "cover_url": "/reader-media/" + relative})

@app.post("/api/reader/works/<int:work_id>/chapters")
def reader_create_chapter(work_id):
    auth = reader_user_required()
    if auth: return auth
    ensure_reader_tables()
    data = request.get_json(silent=True) or {}
    title = str(data.get("title", "")).strip()[:160]
    content = str(data.get("content", "")).strip()
    if not title:
        return jsonify({"error": "Укажи название главы"}), 400
    if len(content) > 200000:
        return jsonify({"error": "Текст главы слишком большой (максимум 200 000 символов)"}), 413
    with connect() as con:
        work = con.execute(
            "SELECT category FROM reader_works WHERE id = ? AND author_id = ? AND status IN ('draft', 'published')",
            (work_id, session["user_id"])
        ).fetchone()
        if not work:
            return jsonify({"error": "Черновик произведения не найден"}), 404
        number = con.execute(
            "SELECT COALESCE(MAX(chapter_number), 0) + 1 FROM reader_chapters WHERE work_id = ?",
            (work_id,)
        ).fetchone()[0]
        cur = con.execute("""
            INSERT INTO reader_chapters (work_id, chapter_number, title, content)
            VALUES (?, ?, ?, ?)
        """, (work_id, number, title, content))
        chapter_id = cur.lastrowid
    return jsonify({"ok": True, "id": chapter_id, "chapter_number": number}), 201

@app.post("/api/reader/works/<int:work_id>/sync-project-chapter")
def reader_sync_project_chapter(work_id):
    auth = reader_user_required()
    if auth: return auth
    ensure_reader_tables()
    chapter_number = 2
    filename = "chapter-02.md"

    with connect() as con:
        work = con.execute(
            "SELECT title, category FROM reader_works WHERE id = ? AND author_id = ?",
            (work_id, session["user_id"])
        ).fetchone()
        if not work:
            return jsonify({"error": "Произведение не найдено"}), 404
        if work[1] != "novel" or (work[0] or "").strip().casefold() != "когда тьма пробуждается":
            return jsonify({"error": "Обновление доступно только для новеллы «Когда тьма пробуждается»"}), 403
        chapter = con.execute(
            "SELECT id FROM reader_chapters WHERE work_id = ? AND chapter_number = ?",
            (work_id, chapter_number)
        ).fetchone()
        if not chapter:
            return jsonify({"error": "Глава 2 ещё не импортирована"}), 404

        source_url = (
            "https://raw.githubusercontent.com/aleksejdunicev43-cyber/Rebunar/main/"
            "novels/when-darkness-awakens/" + filename
        )
        try:
            source_request = Request(source_url, headers={"User-Agent": "Rebunar-Project-Importer/1.0"})
            with urlopen(source_request, timeout=20) as response:
                raw_content = response.read(200001)
            if len(raw_content) > 200000:
                return jsonify({"error": "Файл главы превышает допустимый размер"}), 413
            markdown = raw_content.decode("utf-8-sig")
        except (HTTPError, URLError, TimeoutError, UnicodeDecodeError, OSError) as error:
            app.logger.warning("Project chapter sync failed: %s", error)
            return jsonify({"error": "Не удалось получить обновлённый текст главы. Попробуй позже."}), 502

        lines = markdown.splitlines()
        expected_prefix = "# Глава 2. "
        if not lines or not lines[0].startswith(expected_prefix):
            return jsonify({"error": "Заголовок файла главы не прошёл проверку"}), 422
        title = lines[0][len(expected_prefix):].strip()[:160]
        content = "\n".join(lines[1:]).strip()
        if not title or not content:
            return jsonify({"error": "В файле главы отсутствует название или текст"}), 422

        con.execute("""
            UPDATE reader_chapters
            SET title = ?, content = ?
            WHERE id = ? AND work_id = ? AND chapter_number = ?
        """, (title, content, chapter[0], work_id, chapter_number))

    return jsonify({
        "ok": True,
        "id": chapter[0],
        "chapter_number": chapter_number,
        "title": title,
        "preserved_status": True
    })


@app.post("/api/reader/works/<int:work_id>/import-project-chapter")
def reader_import_project_chapter(work_id):
    auth = reader_user_required()
    if auth: return auth
    ensure_reader_tables()
    data = request.get_json(silent=True) or {}
    try:
        chapter_number = int(data.get("chapter_number", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "Неверный номер главы"}), 400

    # Only chapters explicitly stored in the Rebunar novel repository can be imported.
    project_chapters = {
        2: "chapter-02.md",
        3: "chapter-03.md",
        4: "chapter-04.md",
    }
    filename = project_chapters.get(chapter_number)
    if not filename:
        return jsonify({"error": "Эта глава пока не доступна для импорта"}), 400

    with connect() as con:
        work = con.execute(
            "SELECT title, category FROM reader_works WHERE id = ? AND author_id = ?",
            (work_id, session["user_id"])
        ).fetchone()
        if not work:
            return jsonify({"error": "Произведение не найдено"}), 404
        if work[1] != "novel" or (work[0] or "").strip().casefold() != "когда тьма пробуждается":
            return jsonify({"error": "Импорт доступен только для новеллы «Когда тьма пробуждается»"}), 403
        existing = con.execute(
            "SELECT id, title FROM reader_chapters WHERE work_id = ? AND chapter_number = ?",
            (work_id, chapter_number)
        ).fetchone()
        if existing:
            return jsonify({
                "error": "Глава с таким номером уже существует. Импорт отменён, данные не изменены.",
                "existing_title": existing[1]
            }), 409

        source_url = (
            "https://raw.githubusercontent.com/aleksejdunicev43-cyber/Rebunar/main/"
            "novels/when-darkness-awakens/" + filename
        )
        try:
            source_request = Request(source_url, headers={"User-Agent": "Rebunar-Project-Importer/1.0"})
            with urlopen(source_request, timeout=20) as response:
                raw_content = response.read(200001)
            if len(raw_content) > 200000:
                return jsonify({"error": "Файл главы превышает допустимый размер"}), 413
            markdown = raw_content.decode("utf-8-sig")
        except (HTTPError, URLError, TimeoutError, UnicodeDecodeError, OSError) as error:
            app.logger.warning("Project chapter import failed: %s", error)
            return jsonify({"error": "Не удалось получить файл главы из проекта. Попробуй позже."}), 502

        lines = markdown.splitlines()
        expected_prefix = "# Глава " + str(chapter_number) + ". "
        if not lines or not lines[0].startswith(expected_prefix):
            return jsonify({"error": "Заголовок файла главы не прошёл проверку"}), 422
        title = lines[0][len(expected_prefix):].strip()[:160]
        content = "\n".join(lines[1:]).strip()
        if not title or not content:
            return jsonify({"error": "В файле главы отсутствует название или текст"}), 422

        try:
            cursor = con.execute("""
                INSERT INTO reader_chapters (work_id, chapter_number, title, content, status)
                VALUES (?, ?, ?, ?, 'draft')
            """, (work_id, chapter_number, title, content))
        except sqlite3.IntegrityError:
            return jsonify({"error": "Глава с таким номером уже существует. Дубликат не создан."}), 409

        chapter_id = cursor.lastrowid

    return jsonify({
        "ok": True,
        "id": chapter_id,
        "chapter_number": chapter_number,
        "title": title,
        "status": "draft"
    }), 201


@app.post("/api/reader/chapters/<int:chapter_id>/pages")
def reader_upload_page(chapter_id):
    auth = reader_user_required()
    if auth: return auth
    ensure_reader_tables()
    file = request.files.get("image")
    if not file:
        return jsonify({"error": "Выбери страницу вебтуна"}), 400
    raw = file.read(READER_MAX_IMAGE + 1)
    if len(raw) > READER_MAX_IMAGE:
        return jsonify({"error": "Одна страница должна быть не больше 8 МБ"}), 413
    try:
        image = Image.open(BytesIO(raw))
        image = ImageOps.exif_transpose(image)
        image.load()
        if image.width * image.height > 40000000:
            return jsonify({"error": "Слишком большое разрешение изображения"}), 400
        image.thumbnail((2400, 12000))
        image = image.convert("RGB")
        folder = READER_STORAGE / "webtoons"
        folder.mkdir(parents=True, exist_ok=True)
        filename = uuid.uuid4().hex + ".webp"
        image.save(folder / filename, "WEBP", quality=88, method=6)
    except (UnidentifiedImageError, OSError, ValueError):
        return jsonify({"error": "Файл не является корректным изображением"}), 400
    with connect() as con:
        con.row_factory = sqlite3.Row
        chapter = con.execute("""
            SELECT c.work_id, w.category
            FROM reader_chapters c JOIN reader_works w ON w.id = c.work_id
            WHERE c.id = ? AND c.status = 'draft'
              AND w.author_id = ?
        """, (chapter_id, session["user_id"])).fetchone()
        if not chapter or chapter["category"] != "webtoon":
            (folder / filename).unlink(missing_ok=True)
            return jsonify({"error": "Черновик вебтуна не найден"}), 404
        number = con.execute(
            "SELECT COALESCE(MAX(page_number), 0) + 1 FROM reader_pages WHERE chapter_id = ?",
            (chapter_id,)
        ).fetchone()[0]
        relative = "webtoons/" + filename
        con.execute(
            "INSERT INTO reader_pages (chapter_id, page_number, image_path) VALUES (?, ?, ?)",
            (chapter_id, number, relative)
        )
    return jsonify({"ok": True, "page_number": number, "image_url": "/reader-media/" + relative})

@app.post("/api/reader/chapters/<int:chapter_id>/publish")
def reader_publish_chapter(chapter_id):
    auth = reader_user_required()
    if auth: return auth
    ensure_reader_tables()
    with connect() as con:
        con.row_factory = sqlite3.Row
        chapter = con.execute("""
            SELECT c.*, w.category, w.id AS work_id
            FROM reader_chapters c JOIN reader_works w ON w.id = c.work_id
            WHERE c.id = ? AND w.author_id = ?
        """, (chapter_id, session["user_id"])).fetchone()
        if not chapter:
            return jsonify({"error": "Глава не найдена"}), 404
        if chapter["category"] == "novel" and not chapter["content"].strip():
            return jsonify({"error": "Добавь текст главы перед публикацией"}), 400
        if chapter["category"] == "webtoon":
            pages = con.execute("SELECT COUNT(*) FROM reader_pages WHERE chapter_id = ?", (chapter_id,)).fetchone()[0]
            if not pages:
                return jsonify({"error": "Добавь хотя бы одну страницу вебтуна"}), 400
        con.execute("""
            UPDATE reader_chapters SET status = 'published', published_at = CURRENT_TIMESTAMP
            WHERE id = ?
        """, (chapter_id,))
    return jsonify({"ok": True})

@app.post("/api/reader/works/<int:work_id>/publish")
def reader_publish_work(work_id):
    auth = reader_user_required()
    if auth: return auth
    ensure_reader_tables()
    with connect() as con:
        work = con.execute("""
            SELECT category, cover_path FROM reader_works
            WHERE id = ? AND author_id = ? AND status = 'draft'
        """, (work_id, session["user_id"])).fetchone()
        if not work:
            return jsonify({"error": "Черновик не найден"}), 404
        if not work[1]:
            return jsonify({"error": "Сначала добавь обложку произведения"}), 400
        chapters = con.execute("""
            SELECT COUNT(*) FROM reader_chapters
            WHERE work_id = ? AND status = 'published'
        """, (work_id,)).fetchone()[0]
        if not chapters:
            return jsonify({"error": "Сначала опубликуй хотя бы одну главу"}), 400
        con.execute("""
            UPDATE reader_works SET status = 'published',
                published_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        """, (work_id,))
    return jsonify({"ok": True})


@app.post("/api/register")
def register():
    data = request.get_json(silent=True) or {}
    username = str(data.get("username", "")).strip()[:50]
    password = str(data.get("password", ""))

    if len(username) < 3 or len(password) < 8 or len(password) > 128:
        return jsonify({"error": "Логин минимум 3 символа, пароль от 8 до 128 символов"}), 400

    password_hash = generate_password_hash(password)

    try:
        with connect() as con:
            cur = con.execute(
                "INSERT INTO users (username, password) VALUES (?, ?)",
                (username, password_hash)
            )
            user_id = cur.lastrowid

            con.execute(
                """
                INSERT INTO registration_events (user_id, registered_at)
                VALUES (?, CURRENT_TIMESTAMP)
                """,
                (user_id,)
            )

        return jsonify({
            "id": user_id,
            "username": username
        }), 201

    except sqlite3.IntegrityError:
        return jsonify({"error": "Такой пользователь уже существует"}), 409


@app.post("/api/login")
def login():
    data = request.get_json(silent=True) or {}
    username = str(data.get("username", "")).strip()[:50]
    password = str(data.get("password", ""))
    password_hash = hashlib.sha256(password.encode("utf-8")).hexdigest()

    with connect() as con:
        con.row_factory = sqlite3.Row
        user = con.execute(
            """
            SELECT u.id, u.username, u.password, u.display_name, u.bio, u.avatar, u.profile_cover
            FROM users u
            WHERE u.username = ?
            """,
            (username,)
        ).fetchone()

        ok = False
        if user:
            stored = user["password"]
            if stored.startswith(("pbkdf2:", "scrypt:")):
                ok = check_password_hash(stored, password)
            elif stored == hashlib.sha256(password.encode("utf-8")).hexdigest():
                ok = True
                con.execute(
                    "UPDATE users SET password = ? WHERE id = ?",
                    (generate_password_hash(password), user["id"])
                )

    if not ok:
        return jsonify({"error": "Неверный логин или пароль"}), 401

    session.clear()
    session["user_id"] = user["id"]
    session["username"] = user["username"]
    session.permanent = True

    return jsonify({
        "id": user["id"],
        "username": user["username"],
        "display_name": user["display_name"] or "",
        "bio": user["bio"] or "",
        "avatar": user["avatar"] or "",
        "profile_cover": user["profile_cover"] or ""
    }), 200


@app.post("/api/security/password")
def change_password():
    if "user_id" not in session:
        return jsonify({"error": "Необходимо войти в аккаунт"}), 401

    data = request.get_json(silent=True) or {}
    current_password = str(data.get("current_password", ""))
    new_password = str(data.get("new_password", ""))

    if len(new_password) < 8 or len(new_password) > 128:
        return jsonify({
            "error": "Новый пароль должен содержать от 8 до 128 символов"
        }), 400

    with connect() as con:
        con.row_factory = sqlite3.Row
        user = con.execute(
            "SELECT id, password FROM users WHERE id = ?",
            (session["user_id"],)
        ).fetchone()

        if not user:
            session.clear()
            return jsonify({"error": "Пользователь не найден"}), 401

        stored = user["password"]

        if stored.startswith(("pbkdf2:", "scrypt:")):
            valid = check_password_hash(stored, current_password)
        else:
            valid = (
                stored ==
                hashlib.sha256(current_password.encode("utf-8")).hexdigest()
            )

        if not valid:
            return jsonify({"error": "Текущий пароль указан неверно"}), 401

        new_password_hash = generate_password_hash(new_password)

        con.execute(
            "UPDATE users SET password = ? WHERE id = ?",
            (new_password_hash, user["id"])
        )

    return jsonify({"ok": True}), 200


@app.get("/api/me")
def me():
    if "user_id" not in session:
        return jsonify({"logged_in": False}), 200

    with connect() as con:
        con.row_factory = sqlite3.Row
        user = con.execute(
            """SELECT u.id, u.username, u.display_name, u.bio, u.avatar, u.profile_cover
               FROM users u
               WHERE u.id = ?""",
            (session["user_id"],)
        ).fetchone()

    if not user:
        session.clear()
        return jsonify({"logged_in": False}), 200

    return jsonify({
        "logged_in": True,
        "id": user["id"],
        "username": user["username"],
        "display_name": user["display_name"] or "",
        "bio": user["bio"] or "",
        "avatar": user["avatar"] or "",
        "profile_cover": user["profile_cover"] or ""
    }), 200



@app.get("/api/users/search")
def search_users():
    if "user_id" not in session:
        return jsonify({"error": "Необходимо войти в аккаунт"}), 401

    q = str(request.args.get("q", "")).strip()[:50]
    if not q:
        return jsonify([]), 200

    with connect() as con:
        con.row_factory = sqlite3.Row
        rows = con.execute("""
            SELECT u.id, u.username, u.display_name, u.avatar
            FROM users u
            WHERE u.id != ?
              AND (u.username LIKE ? OR u.display_name LIKE ?)
            ORDER BY u.username
            LIMIT 30
        """, (
            session["user_id"],
            "%" + q + "%",
            "%" + q + "%"
        )).fetchall()
    return jsonify([
        {
            "id": row["id"],
            "username": row["username"],
            "display_name": row["display_name"] or row["username"],
            "avatar": row["avatar"] or ""
        }
        for row in rows
    ]), 200



@app.get("/api/users")
def list_users():
    if "user_id" not in session:
        return jsonify({"error": "Необходимо войти в аккаунт"}), 401

    query = str(request.args.get("q", "")).strip().lstrip("@")[:50]
    try:
        page = max(1, int(request.args.get("page", 1)))
        limit = min(50, max(1, int(request.args.get("limit", 20))))
    except (TypeError, ValueError):
        return jsonify({"error": "Некорректные параметры списка"}), 400

    pattern = "%" + query + "%"
    where = ""
    params = []
    if query:
        where = "WHERE u.username LIKE ? OR COALESCE(u.display_name, '') LIKE ?"
        params.extend((pattern, pattern))

    offset = (page - 1) * limit
    with connect() as con:
        con.row_factory = sqlite3.Row
        total_registered = con.execute(
            "SELECT COUNT(*) FROM users"
        ).fetchone()[0]
        total_results = con.execute(
            "SELECT COUNT(*) FROM users u " + where,
            params
        ).fetchone()[0]
        pages = max(1, (total_results + limit - 1) // limit)

        rows = con.execute("""
            SELECT
                u.id,
                u.username,
                u.display_name,
                u.avatar,
                EXISTS(
                    SELECT 1 FROM user_presence p
                    WHERE p.user_id = u.id
                      AND p.last_seen >= datetime('now', '-5 minutes')
                ) AS online
            FROM users u
            """ + where + """
            ORDER BY u.id DESC
            LIMIT ? OFFSET ?
        """, params + [limit, offset]).fetchall()

    return jsonify({
        "total_registered": total_registered,
        "total_results": total_results,
        "page": page,
        "pages": pages,
        "users": [
            {
                "id": row["id"],
                "username": row["username"],
                "display_name": row["display_name"] or row["username"],
                "avatar": row["avatar"] or "",
                "online": bool(row["online"]),
                "is_me": row["id"] == session["user_id"]
            }
            for row in rows
        ]
    }), 200


@app.get("/api/users/<int:profile_user_id>/profile")
def get_public_user_profile(profile_user_id):
    if "user_id" not in session:
        return jsonify({"error": "Необходимо войти в аккаунт"}), 401

    with connect() as con:
        con.row_factory = sqlite3.Row
        row = con.execute("""
            SELECT
                u.id, u.username, u.display_name, u.avatar, u.bio, u.profile_cover,
                EXISTS(
                    SELECT 1 FROM user_presence p
                    WHERE p.user_id = u.id
                      AND p.last_seen >= datetime('now', '-5 minutes')
                ) AS online
            FROM users u
            WHERE u.id = ?
        """, (profile_user_id,)).fetchone()

    if not row:
        return jsonify({"error": "Пользователь не найден"}), 404

    return jsonify({
        "id": row["id"],
        "username": row["username"],
        "display_name": row["display_name"] or row["username"],
        "avatar": row["avatar"] or "",
        "profile_cover": row["profile_cover"] or "",
        "bio": row["bio"] or "",
        "online": bool(row["online"]),
        "is_me": row["id"] == session["user_id"]
    }), 200


@app.post("/api/profile")
def update_profile():
    if "user_id" not in session:
        return jsonify({"error": "Необходимо войти в аккаунт"}), 401

    data = request.get_json(silent=True) or {}
    display_name = str(data.get("display_name", "")).strip()[:100]
    username = str(data.get("username", "")).strip()[:50]
    bio = str(data.get("bio", "")).strip()[:500]

    if username.startswith("@"):
        username = username[1:].strip()

    if len(username) < 3:
        return jsonify({"error": "Имя пользователя должно содержать минимум 3 символа"}), 400

    if not username.replace("_", "").isalnum():
        return jsonify({
            "error": "Имя пользователя может содержать только буквы, цифры и символ _"
        }), 400

    try:
        with connect() as con:
            con.execute(
                "UPDATE users SET username = ?, display_name = ?, bio = ? WHERE id = ?",
                (username, display_name, bio, session["user_id"])
            )
    except sqlite3.IntegrityError:
        return jsonify({"error": "Такое имя пользователя уже занято"}), 409

    return jsonify({
        "ok": True,
        "username": username,
        "display_name": display_name,
        "bio": bio
    }), 200


def remove_replaced_profile_media(stored_url, media_kind):
    """Delete an old profile image only when it is a local, unreferenced upload."""
    config = {
        "avatar": ("avatar", "/uploads/avatars/", "avatars"),
        "cover": ("profile_cover", "/uploads/profile-covers/", "profile_covers"),
    }
    if media_kind not in config or not isinstance(stored_url, str):
        return False

    column, url_prefix, folder_name = config[media_kind]
    if not stored_url.startswith(url_prefix):
        return False

    filename = stored_url[len(url_prefix):]
    if not filename or Path(filename).name != filename:
        return False

    folder = (BASE / "uploads" / folder_name).resolve()
    media_file = (folder / filename).resolve()
    if media_file.parent != folder:
        return False

    with connect() as con:
        still_used = con.execute(
            f"SELECT 1 FROM users WHERE {column} = ? LIMIT 1",
            (stored_url,),
        ).fetchone()
    if still_used:
        return False

    if media_file.is_file():
        media_file.unlink()
        return True
    return False


@app.post("/api/profile/avatar")
def upload_profile_avatar():
    if "user_id" not in session:
        return jsonify({"error": "Необходимо войти в аккаунт"}), 401

    file = request.files.get("avatar")
    if not file:
        return jsonify({"error": "Фотография не выбрана"}), 400

    data = file.read(2 * 1024 * 1024 + 1)
    if len(data) > 2 * 1024 * 1024:
        return jsonify({"error": "Размер аватара не должен превышать 2 МБ"}), 413

    if not data.startswith(b"\xff\xd8\xff"):
        return jsonify({"error": "Ожидается готовое изображение JPEG"}), 400

    folder = BASE / "uploads" / "avatars"
    folder.mkdir(parents=True, exist_ok=True)

    filename = uuid.uuid4().hex + ".jpg"
    new_file = folder / filename
    new_file.write_bytes(data)
    avatar_url = "/uploads/avatars/" + filename
    old_avatar = None

    try:
        with connect() as con:
            user = con.execute(
                "SELECT avatar FROM users WHERE id = ?",
                (session["user_id"],),
            ).fetchone()
            if not user:
                new_file.unlink(missing_ok=True)
                return jsonify({"error": "Пользователь не найден"}), 404
            old_avatar = user[0]
            con.execute(
                "UPDATE users SET avatar = ? WHERE id = ?",
                (avatar_url, session["user_id"]),
            )
    except Exception:
        new_file.unlink(missing_ok=True)
        raise

    if old_avatar and old_avatar != avatar_url:
        remove_replaced_profile_media(old_avatar, "avatar")

    return jsonify({"ok": True, "avatar": avatar_url}), 200


@app.get("/uploads/avatars/<filename>")
def get_profile_avatar(filename):
    if Path(filename).name != filename:
        return jsonify({"error": "Фотография не найдена"}), 404

    return send_from_directory(BASE / "uploads" / "avatars", filename)


@app.post("/api/profile/cover")
def upload_profile_cover():
    if "user_id" not in session:
        return jsonify({"error": "Необходимо войти в аккаунт"}), 401

    file = request.files.get("cover")
    if not file:
        return jsonify({"error": "Изображение обложки не выбрано"}), 400

    data = file.read(5 * 1024 * 1024 + 1)
    if len(data) > 5 * 1024 * 1024:
        return jsonify({"error": "Размер обложки не должен превышать 5 МБ"}), 413

    if data.startswith(b"\xff\xd8\xff"):
        extension = ".jpg"
    elif data.startswith(b"\x89PNG\r\n\x1a\n"):
        extension = ".png"
    elif len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        extension = ".webp"
    else:
        return jsonify({"error": "Ожидается изображение JPEG, PNG или WebP"}), 400

    folder = BASE / "uploads" / "profile_covers"
    folder.mkdir(parents=True, exist_ok=True)
    filename = uuid.uuid4().hex + extension
    new_file = folder / filename
    new_file.write_bytes(data)
    cover_url = "/uploads/profile-covers/" + filename
    old_cover = None

    try:
        with connect() as con:
            user = con.execute(
                "SELECT profile_cover FROM users WHERE id = ?",
                (session["user_id"],),
            ).fetchone()
            if not user:
                new_file.unlink(missing_ok=True)
                return jsonify({"error": "Пользователь не найден"}), 404
            old_cover = user[0]
            con.execute(
                "UPDATE users SET profile_cover = ? WHERE id = ?",
                (cover_url, session["user_id"]),
            )
    except Exception:
        new_file.unlink(missing_ok=True)
        raise

    if old_cover and old_cover != cover_url:
        remove_replaced_profile_media(old_cover, "cover")

    return jsonify({"ok": True, "profile_cover": cover_url}), 200


@app.get("/uploads/profile-covers/<filename>")
def get_profile_cover(filename):
    if Path(filename).name != filename:
        return jsonify({"error": "Обложка не найдена"}), 404

    return send_from_directory(BASE / "uploads" / "profile_covers", filename)


@app.post("/api/logout")
def logout():
    presence_id = session.get("presence_id")

    if presence_id:
        with connect() as con:
            con.execute(
                "DELETE FROM user_presence WHERE presence_id = ?",
                (presence_id,)
            )

    session.clear()
    response = jsonify({"logged_in": False})
    response.delete_cookie(
        app.config.get("SESSION_COOKIE_NAME", "session"),
        path=app.config.get("SESSION_COOKIE_PATH") or "/",
        domain=app.config.get("SESSION_COOKIE_DOMAIN"),
        secure=app.config.get("SESSION_COOKIE_SECURE", False),
        httponly=app.config.get("SESSION_COOKIE_HTTPONLY", True),
        samesite=app.config.get("SESSION_COOKIE_SAMESITE"),
    )
    return response, 200


@app.post("/api/messages/send")
def send_message():
    if "user_id" not in session:
        return jsonify({"error": "Войди в аккаунт"}), 401

    data = request.get_json(silent=True) or {}
    receiver_id = data.get("receiver_id")
    text = str(data.get("text", "")).strip()
    raw_reply_to_id = data.get("reply_to_id")
    try:
        reply_to_id = int(raw_reply_to_id) if raw_reply_to_id not in (None, "") else None
    except (TypeError, ValueError):
        return jsonify({"error": "Некорректное сообщение для ответа"}), 400

    if not receiver_id or not text:
        return jsonify({"error": "Нужны получатель и текст"}), 400

    try:
        receiver_id = int(receiver_id)
    except (TypeError, ValueError):
        return jsonify({"error": "Некорректный получатель"}), 400

    if receiver_id == session["user_id"]:
        return jsonify({"error": "Нельзя отправить сообщение самому себе"}), 400

    with connect() as con:
        user = con.execute(
            "SELECT id FROM users WHERE id = ?", (receiver_id,)
        ).fetchone()

        if not user:
            return jsonify({"error": "Пользователь не найден"}), 404
        if reply_to_id is not None:
            replied = con.execute("""
                SELECT id FROM messages
                WHERE id = ? AND (
                    (sender_id = ? AND receiver_id = ?)
                    OR (sender_id = ? AND receiver_id = ?)
                )
            """, (reply_to_id, session["user_id"], receiver_id, receiver_id, session["user_id"])).fetchone()
            if not replied:
                return jsonify({"error": "Сообщение, на которое ты отвечаешь, не найдено"}), 404

        con.execute("""
            DELETE FROM hidden_chats
            WHERE (user_id = ? AND other_user_id = ?)
               OR (user_id = ? AND other_user_id = ?)
        """, (session["user_id"], receiver_id, receiver_id, session["user_id"]))

        cur = con.execute(
            "INSERT INTO messages (sender_id, receiver_id, text, reply_to_id) VALUES (?, ?, ?, ?)",
            (session["user_id"], receiver_id, text[:5000], reply_to_id)
        )

    return jsonify({"id": cur.lastrowid, "ok": True}), 201



@app.post("/api/messages/image")
def upload_message_image():
    if "user_id" not in session:
        return jsonify({"error": "Необходимо войти в аккаунт"}), 401

    receiver_id = request.form.get("receiver_id")
    try:
        receiver_id = int(receiver_id)
    except (TypeError, ValueError):
        return jsonify({"error": "Некорректный получатель"}), 400

    raw_reply_to_id = request.form.get("reply_to_id")
    try:
        reply_to_id = int(raw_reply_to_id) if raw_reply_to_id not in (None, "") else None
    except (TypeError, ValueError):
        return jsonify({"error": "Некорректное сообщение для ответа"}), 400

    me = session["user_id"]
    if receiver_id == me:
        return jsonify({"error": "Нельзя отправить сообщение самому себе"}), 400

    file = request.files.get("image")
    if not file or not file.filename:
        return jsonify({"error": "Фотография не выбрана"}), 400

    data = file.read(10 * 1024 * 1024 + 1)
    if len(data) > 10 * 1024 * 1024:
        return jsonify({"error": "Размер фотографии не должен превышать 10 МБ"}), 413

    if data.startswith(b"\xff\xd8\xff"):
        ext = "jpg"
    elif data.startswith(b"\x89PNG\r\n\x1a\n"):
        ext = "png"
    elif data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        ext = "webp"
    else:
        return jsonify({"error": "Разрешены JPG, PNG и WebP"}), 400

    with connect() as con:
        user = con.execute("SELECT id FROM users WHERE id = ?", (receiver_id,)).fetchone()
        if not user:
            return jsonify({"error": "Пользователь не найден"}), 404
        if reply_to_id is not None:
            replied = con.execute("""
                SELECT id FROM messages
                WHERE id = ? AND (
                    (sender_id = ? AND receiver_id = ?)
                    OR (sender_id = ? AND receiver_id = ?)
                )
            """, (reply_to_id, me, receiver_id, receiver_id, me)).fetchone()
            if not replied:
                return jsonify({"error": "Сообщение, на которое ты отвечаешь, не найдено"}), 404

        folder = BASE / "uploads" / "messages"
        folder.mkdir(parents=True, exist_ok=True)
        filename = uuid.uuid4().hex + "." + ext
        (folder / filename).write_bytes(data)

        con.execute("""
            DELETE FROM hidden_chats
            WHERE (user_id = ? AND other_user_id = ?)
               OR (user_id = ? AND other_user_id = ?)
        """, (me, receiver_id, receiver_id, me))

        cur = con.execute("""
            INSERT INTO messages (sender_id, receiver_id, text, image_path, reply_to_id)
            VALUES (?, ?, ?, ?, ?)
        """, (me, receiver_id, "[Фото]", filename, reply_to_id))

    return jsonify({"ok": True, "id": cur.lastrowid}), 201


@app.post("/api/messages/audio")
def upload_message_audio():
    if "user_id" not in session:
        return jsonify({"error": "Необходимо войти в аккаунт"}), 401
    try: receiver_id = int(request.form.get("receiver_id", ""))
    except (TypeError, ValueError): return jsonify({"error": "Некорректный получатель"}), 400
    me = session["user_id"]
    if receiver_id == me: return jsonify({"error": "Нельзя отправить сообщение самому себе"}), 400
    file = request.files.get("audio")
    if not file or not file.filename: return jsonify({"error": "Голосовая запись не найдена"}), 400
    mime = (file.mimetype or "").lower().split(";")[0]
    formats = {"audio/webm":"webm","audio/ogg":"ogg","audio/mp4":"m4a","audio/mpeg":"mp3","audio/aac":"aac","audio/wav":"wav","audio/x-wav":"wav"}
    ext = formats.get(mime)
    if not ext: return jsonify({"error": "Формат голосовой записи не поддерживается"}), 400
    data = file.read(15 * 1024 * 1024 + 1)
    if not data or len(data) > 15 * 1024 * 1024:
        return jsonify({"error": "Голосовое сообщение должно быть не больше 15 МБ"}), 413
    with connect() as con:
        user = con.execute("SELECT id FROM users WHERE id = ?", (receiver_id,)).fetchone()
        if not user: return jsonify({"error": "Пользователь не найден"}), 404
        folder = BASE / "uploads" / "messages"; folder.mkdir(parents=True, exist_ok=True)
        filename = uuid.uuid4().hex + "." + ext; (folder / filename).write_bytes(data)
        con.execute("""DELETE FROM hidden_chats WHERE (user_id = ? AND other_user_id = ?) OR (user_id = ? AND other_user_id = ?)""", (me, receiver_id, receiver_id, me))
        cur = con.execute("INSERT INTO messages (sender_id, receiver_id, text, audio_path) VALUES (?, ?, ?, ?)", (me, receiver_id, "[Голосовое сообщение]", filename))
    return jsonify({"ok": True, "id": cur.lastrowid}), 201

@app.get("/api/messages/audio/<filename>")
def get_message_audio(filename):
    if "user_id" not in session: return jsonify({"error": "Необходимо войти в аккаунт"}), 401
    if Path(filename).name != filename: return jsonify({"error": "Запись не найдена"}), 404
    me = session["user_id"]
    with connect() as con:
        row = con.execute("""
            SELECT id FROM messages
            WHERE audio_path = ? AND (sender_id = ? OR receiver_id = ?)
              AND NOT EXISTS (SELECT 1 FROM hidden_messages hm WHERE hm.message_id = messages.id AND hm.user_id = ?)
        """, (filename, me, me, me)).fetchone()
    if not row: return jsonify({"error": "Запись не найдена"}), 404
    return send_from_directory(BASE / "uploads" / "messages", filename, conditional=True)


@app.post("/api/messages/video")
def upload_message_video():
    if "user_id" not in session:
        return jsonify({"error": "Необходимо войти в аккаунт"}), 401
    try:
        receiver_id = int(request.form.get("receiver_id", ""))
    except (TypeError, ValueError):
        return jsonify({"error": "Некорректный получатель"}), 400
    me = session["user_id"]
    if receiver_id == me:
        return jsonify({"error": "Нельзя отправить видео самому себе"}), 400
    raw_reply_to_id = request.form.get("reply_to_id")
    try:
        reply_to_id = int(raw_reply_to_id) if raw_reply_to_id not in (None, "") else None
    except (TypeError, ValueError):
        return jsonify({"error": "Некорректное сообщение для ответа"}), 400
    file = request.files.get("video")
    if not file or not file.filename:
        return jsonify({"error": "Видеозапись не найдена"}), 400
    mime = (file.mimetype or "").lower().split(";")[0]
    formats = {"video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov"}
    ext = formats.get(mime)
    if not ext:
        return jsonify({"error": "Поддерживаются MP4, WebM и MOV"}), 400
    data = file.read(50 * 1024 * 1024 + 1)
    if not data or len(data) > 50 * 1024 * 1024:
        return jsonify({"error": "Видео должно быть не больше 50 МБ"}), 413
    valid_signature = (
        (ext in ("mp4", "mov") and len(data) > 12 and data[4:8] == b"ftyp")
        or (ext == "webm" and data.startswith(bytes.fromhex("1A45DFA3")))
    )
    if not valid_signature:
        return jsonify({"error": "Файл не похож на поддерживаемое видео"}), 400
    with connect() as con:
        if not con.execute("SELECT id FROM users WHERE id = ?", (receiver_id,)).fetchone():
            return jsonify({"error": "Пользователь не найден"}), 404
        if reply_to_id is not None:
            replied = con.execute("""
                SELECT id FROM messages
                WHERE id = ? AND (
                    (sender_id = ? AND receiver_id = ?)
                    OR (sender_id = ? AND receiver_id = ?)
                )
            """, (reply_to_id, me, receiver_id, receiver_id, me)).fetchone()
            if not replied:
                return jsonify({"error": "Сообщение, на которое ты отвечаешь, не найдено"}), 404
        folder = BASE / "uploads" / "messages"
        folder.mkdir(parents=True, exist_ok=True)
        filename = uuid.uuid4().hex + "." + ext
        (folder / filename).write_bytes(data)
        con.execute("""DELETE FROM hidden_chats WHERE (user_id = ? AND other_user_id = ?) OR (user_id = ? AND other_user_id = ?)""", (me, receiver_id, receiver_id, me))
        cur = con.execute(
            "INSERT INTO messages (sender_id, receiver_id, text, video_path, reply_to_id) VALUES (?, ?, ?, ?, ?)",
            (me, receiver_id, "[Видео]", filename, reply_to_id)
        )
    return jsonify({"ok": True, "id": cur.lastrowid}), 201


@app.get("/api/messages/video/<filename>")
def get_message_video(filename):
    if "user_id" not in session:
        return jsonify({"error": "Необходимо войти в аккаунт"}), 401
    if Path(filename).name != filename:
        return jsonify({"error": "Видео не найдено"}), 404
    me = session["user_id"]
    with connect() as con:
        row = con.execute("""
            SELECT id FROM messages
            WHERE video_path = ? AND (sender_id = ? OR receiver_id = ?)
              AND NOT EXISTS (
                  SELECT 1 FROM hidden_messages hm
                  WHERE hm.message_id = messages.id AND hm.user_id = ?
              )
        """, (filename, me, me, me)).fetchone()
    if not row:
        return jsonify({"error": "Видео не найдено"}), 404
    return send_from_directory(BASE / "uploads" / "messages", filename, conditional=True)


@app.post("/api/messages/<int:message_id>/reactions")
def toggle_message_reaction(message_id):
    if "user_id" not in session:
        return jsonify({"error": "Войди в аккаунт"}), 401
    data = request.get_json(silent=True) or {}
    emoji = str(data.get("emoji", ""))
    allowed = {"👍", "❤️", "😂", "😮", "😢", "🔥"}
    if emoji not in allowed:
        return jsonify({"error": "Эта реакция не поддерживается"}), 400
    me = session["user_id"]
    with connect() as con:
        message = con.execute("""
            SELECT sender_id, receiver_id FROM messages
            WHERE id = ?
              AND NOT EXISTS (
                  SELECT 1 FROM hidden_messages hm
                  WHERE hm.message_id = messages.id AND hm.user_id = ?
              )
        """, (message_id, me)).fetchone()
        if not message or me not in (message[0], message[1]) or message[0] == message[1]:
            return jsonify({"error": "Сообщение не найдено"}), 404
        current = con.execute(
            "SELECT emoji FROM message_reactions WHERE message_id = ? AND user_id = ?",
            (message_id, me)
        ).fetchone()
        if current and current[0] == emoji:
            con.execute("DELETE FROM message_reactions WHERE message_id = ? AND user_id = ?", (message_id, me))
            active = False
        else:
            con.execute("""
                INSERT INTO message_reactions (message_id, user_id, emoji)
                VALUES (?, ?, ?)
                ON CONFLICT(message_id, user_id)
                DO UPDATE SET emoji = excluded.emoji, created_at = CURRENT_TIMESTAMP
            """, (message_id, me, emoji))
            active = True
    return jsonify({"ok": True, "active": active, "emoji": emoji}), 200


@app.get("/api/messages/image/<filename>")
def get_message_image(filename):
    if "user_id" not in session:
        return jsonify({"error": "Необходимо войти в аккаунт"}), 401
    if Path(filename).name != filename:
        return jsonify({"error": "Фотография не найдена"}), 404

    me = session["user_id"]
    with connect() as con:
        row = con.execute("""
            SELECT id FROM messages
            WHERE image_path = ?
              AND (sender_id = ? OR receiver_id = ?)
              AND NOT EXISTS (SELECT 1 FROM hidden_messages hm WHERE hm.message_id = messages.id AND hm.user_id = ?)
        """, (filename, me, me, me)).fetchone()

    if not row:
        return jsonify({"error": "Фотография не найдена"}), 404

    return send_from_directory(BASE / "uploads" / "messages", filename)


@app.get("/api/messages/self")
def self_messages():
    if "user_id" not in session:
        return jsonify({"error": "Необходимо войти в аккаунт"}), 401

    me = session["user_id"]

    with connect() as con:
        time_column = get_messages_time_column(con)
        rows = con.execute(f"""
            SELECT id, text, {time_column}, image_path
            FROM messages
            WHERE sender_id = ? AND receiver_id = ?
            ORDER BY id ASC
        """, (me, me)).fetchall()

    return jsonify([
        {
            "id": row[0],
            "text": row[1],
            "created_at": row[2],
            "image_url": "/api/messages/self/image/" + row[3] if row[3] else None
        }
        for row in rows
    ]), 200


@app.post("/api/messages/self")
def send_self_message():
    if "user_id" not in session:
        return jsonify({"error": "Необходимо войти в аккаунт"}), 401

    data = request.get_json(silent=True) or {}
    text = str(data.get("text", "")).strip()

    if not text:
        return jsonify({"error": "Пустое сообщение"}), 400

    text = text[:5000]
    me = session["user_id"]

    with connect() as con:
        cur = con.execute("""
            INSERT INTO messages (sender_id, receiver_id, text)
            VALUES (?, ?, ?)
        """, (me, me, text))

    return jsonify({
        "ok": True,
        "id": cur.lastrowid
    }), 201



@app.post("/api/messages/self/image")
def send_self_image():
    if "user_id" not in session:
        return jsonify({"error": "Необходимо войти в аккаунт"}), 401

    file = request.files.get("image")
    if not file or not file.filename:
        return jsonify({"error": "Выбери фотографию"}), 400

    data = file.read(10 * 1024 * 1024 + 1)
    if len(data) > 10 * 1024 * 1024:
        return jsonify({"error": "Максимальный размер — 10 МБ"}), 413

    if data.startswith(b"\xff\xd8\xff"):
        ext = "jpg"
    elif data.startswith(b"\x89PNG\r\n\x1a\n"):
        ext = "png"
    elif data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        ext = "webp"
    else:
        return jsonify({"error": "Разрешены JPG, PNG и WebP"}), 400

    folder = BASE / "uploads" / "self_notes"
    folder.mkdir(parents=True, exist_ok=True)
    filename = uuid.uuid4().hex + "." + ext
    (folder / filename).write_bytes(data)

    me = session["user_id"]
    with connect() as con:
        cur = con.execute("""
            INSERT INTO messages (sender_id, receiver_id, text, image_path)
            VALUES (?, ?, ?, ?)
        """, (me, me, "[Фото]", filename))

    return jsonify({"ok": True, "id": cur.lastrowid}), 201


@app.get("/api/messages/self/image/<filename>")
def get_self_image(filename):
    if "user_id" not in session:
        return jsonify({"error": "Необходимо войти в аккаунт"}), 401

    me = session["user_id"]
    with connect() as con:
        row = con.execute("""
            SELECT id FROM messages
            WHERE sender_id = ? AND receiver_id = ? AND image_path = ?
        """, (me, me, filename)).fetchone()

    if not row or Path(filename).name != filename:
        return jsonify({"error": "Фотография не найдена"}), 404

    return send_from_directory(BASE / "uploads" / "self_notes", filename)


@app.delete("/api/messages/self/<int:message_id>")
def delete_self_message(message_id):
    if "user_id" not in session:
        return jsonify({"error": "Необходимо войти в аккаунт"}), 401

    me = session["user_id"]

    with connect() as con:
        row = con.execute("""
            SELECT image_path FROM messages
            WHERE id = ? AND sender_id = ? AND receiver_id = ?
        """, (message_id, me, me)).fetchone()

        if not row:
            return jsonify({"error": "Заметка не найдена"}), 404

        con.execute("""
            DELETE FROM messages
            WHERE id = ? AND sender_id = ? AND receiver_id = ?
        """, (message_id, me, me))

    if row[0]:
        filename = Path(row[0]).name
        image_file = BASE / "uploads" / "self_notes" / filename
        if filename == row[0] and image_file.is_file():
            image_file.unlink()

    return jsonify({"ok": True}), 200


@app.get("/api/messages/chats")
def message_chats():
    if "user_id" not in session:
        return jsonify({"error": "Войди в аккаунт"}), 401

    me = session["user_id"]

    with connect() as con:
        time_column = get_messages_time_column(con)
        rows = con.execute(f"""
            SELECT
                u.id,
                u.username,
                u.display_name,
                u.avatar,
                m.text,
                m.{time_column} AS created_at
            FROM messages m
            JOIN users u
              ON u.id = CASE
                  WHEN m.sender_id = ? THEN m.receiver_id
                  ELSE m.sender_id
              END
            WHERE m.sender_id != m.receiver_id
              AND m.id IN (
                SELECT MAX(m2.id)
                FROM messages m2
                WHERE (m2.sender_id = ? OR m2.receiver_id = ?)
                  AND m2.sender_id != m2.receiver_id
                  AND NOT EXISTS (
                      SELECT 1 FROM hidden_chats h
                      WHERE h.user_id = ?
                        AND h.other_user_id = CASE
                            WHEN m2.sender_id = ? THEN m2.receiver_id
                            ELSE m2.sender_id
                        END
                  )
                  AND NOT EXISTS (
                      SELECT 1 FROM hidden_messages hm
                      WHERE hm.message_id = m2.id AND hm.user_id = ?
                  )
                GROUP BY CASE
                    WHEN m2.sender_id = ? THEN m2.receiver_id
                    ELSE m2.sender_id
                END
              )
            ORDER BY m.id DESC
        """, (me, me, me, me, me, me, me)).fetchall()

    return jsonify([
        {
            "user_id": row[0],
            "username": row[1],
            "display_name": row[2] or row[1],
            "avatar": row[3] or "",
            "last_message": "Опрос" if row[4] == "[Опрос]" else row[4],
            "created_at": row[5]
        }
        for row in rows
    ])


@app.delete("/api/messages/chats/<int:other_user_id>")
def hide_message_chat(other_user_id):
    if "user_id" not in session:
        return jsonify({"error": "Войди в аккаунт"}), 401

    me = session["user_id"]
    if other_user_id == me:
        return jsonify({"error": "Нельзя удалить этот диалог"}), 400

    with connect() as con:
        user = con.execute(
            "SELECT id FROM users WHERE id = ?", (other_user_id,)
        ).fetchone()
        if not user:
            return jsonify({"error": "Пользователь не найден"}), 404

        # Скрываем диалог только для текущего пользователя. История собеседника не удаляется.
        con.execute("""
            INSERT OR IGNORE INTO hidden_chats (user_id, other_user_id)
            VALUES (?, ?)
        """, (me, other_user_id))

    return jsonify({"ok": True, "hidden_for_me": True}), 200




@app.post("/api/messages/delete")
def delete_selected_messages():
    if "user_id" not in session:
        return jsonify({"error": "Войди в аккаунт"}), 401
    data = request.get_json(silent=True) or {}
    raw_ids = data.get("message_ids")
    if not isinstance(raw_ids, list) or not raw_ids or len(raw_ids) > 100:
        return jsonify({"error": "Выбери от 1 до 100 сообщений"}), 400
    try:
        message_ids = list(dict.fromkeys(int(value) for value in raw_ids))
        chat_with_id = int(data.get("chat_with_id"))
    except (TypeError, ValueError):
        return jsonify({"error": "Некорректные данные для удаления"}), 400
    scope = str(data.get("scope", ""))
    if scope not in ("me", "everyone"):
        return jsonify({"error": "Неизвестный способ удаления"}), 400
    me = session["user_id"]
    if chat_with_id == me:
        return jsonify({"error": "Для Избранного используется отдельное удаление"}), 400

    removed, skipped, media_to_check = 0, 0, []
    with connect() as con:
        if not con.execute("SELECT id FROM users WHERE id = ?", (chat_with_id,)).fetchone():
            return jsonify({"error": "Собеседник не найден"}), 404
        for message_id in message_ids:
            row = con.execute("""
                SELECT sender_id, image_path, audio_path, poll_id, video_path
                FROM messages
                WHERE id = ? AND ((sender_id = ? AND receiver_id = ?)
                                  OR (sender_id = ? AND receiver_id = ?))
            """, (message_id, me, chat_with_id, chat_with_id, me)).fetchone()
            if not row:
                skipped += 1
                continue
            if scope == "me":
                con.execute("INSERT OR IGNORE INTO hidden_messages (user_id, message_id) VALUES (?, ?)", (me, message_id))
                removed += 1
                continue
            if row[0] != me:
                skipped += 1
                continue
            con.execute("DELETE FROM message_reactions WHERE message_id = ?", (message_id,))
            con.execute("DELETE FROM messages WHERE id = ?", (message_id,))
            if row[3]:
                con.execute("DELETE FROM message_poll_votes WHERE poll_id = ?", (row[3],))
                con.execute("DELETE FROM message_poll_options WHERE poll_id = ?", (row[3],))
                con.execute("DELETE FROM message_polls WHERE id = ?", (row[3],))
            if row[1]: media_to_check.append(("image_path", row[1]))
            if row[2]: media_to_check.append(("audio_path", row[2]))
            if row[4]: media_to_check.append(("video_path", row[4]))
            con.execute("DELETE FROM hidden_messages WHERE message_id = ?", (message_id,))
            removed += 1

    for column, stored_name in media_to_check:
        filename = Path(stored_name).name
        if filename != stored_name: continue
        with connect() as con:
            used = con.execute(f"SELECT 1 FROM messages WHERE {column} = ? LIMIT 1", (filename,)).fetchone()
        if not used:
            media_file = BASE / "uploads" / "messages" / filename
            if media_file.is_file(): media_file.unlink()
    return jsonify({"ok": True, "deleted": removed, "skipped": skipped, "scope": scope}), 200


@app.post("/api/messages/self/delete")
def delete_selected_self_notes():
    if "user_id" not in session:
        return jsonify({"error": "Войди в аккаунт"}), 401
    data = request.get_json(silent=True) or {}
    raw_ids = data.get("message_ids")
    if not isinstance(raw_ids, list) or not raw_ids or len(raw_ids) > 100:
        return jsonify({"error": "Выбери от 1 до 100 заметок"}), 400
    try:
        message_ids = list(dict.fromkeys(int(value) for value in raw_ids))
    except (TypeError, ValueError):
        return jsonify({"error": "Некорректный список заметок"}), 400
    me, images_to_check, deleted = session["user_id"], [], 0
    with connect() as con:
        for message_id in message_ids:
            row = con.execute("SELECT image_path FROM messages WHERE id = ? AND sender_id = ? AND receiver_id = ?", (message_id, me, me)).fetchone()
            if not row: continue
            con.execute("DELETE FROM messages WHERE id = ? AND sender_id = ? AND receiver_id = ?", (message_id, me, me))
            if row[0]: images_to_check.append(row[0])
            deleted += 1
    for stored_name in images_to_check:
        filename = Path(stored_name).name
        if filename != stored_name: continue
        with connect() as con:
            used = con.execute("SELECT 1 FROM messages WHERE image_path = ? LIMIT 1", (filename,)).fetchone()
        if not used:
            image_file = BASE / "uploads" / "self_notes" / filename
            if image_file.is_file(): image_file.unlink()
    return jsonify({"ok": True, "deleted": deleted}), 200


@app.post("/api/messages/polls")
def create_message_poll():
    if "user_id" not in session:
        return jsonify({"error": "Войди в аккаунт"}), 401
    data = request.get_json(silent=True) or {}
    try:
        receiver_id = int(data.get("receiver_id"))
    except (TypeError, ValueError):
        return jsonify({"error": "Некорректный получатель"}), 400
    me = session["user_id"]
    if receiver_id == me:
        return jsonify({"error": "Нельзя создать опрос в Избранном"}), 400
    question = str(data.get("question", "")).strip()[:300]
    raw_options = data.get("options")
    if not question:
        return jsonify({"error": "Напиши вопрос"}), 400
    if not isinstance(raw_options, list):
        return jsonify({"error": "Добавь варианты ответа"}), 400
    options = []
    for value in raw_options:
        option = str(value or "").strip()[:120]
        if option and option not in options:
            options.append(option)
    if len(options) < 2:
        return jsonify({"error": "Нужно минимум два разных варианта"}), 400
    if len(options) > 10:
        return jsonify({"error": "Можно добавить не больше 10 вариантов"}), 400
    multiple_answers = bool(data.get("multiple_answers"))
    with connect() as con:
        if not con.execute("SELECT id FROM users WHERE id = ?", (receiver_id,)).fetchone():
            return jsonify({"error": "Пользователь не найден"}), 404
        con.execute("""
            DELETE FROM hidden_chats
            WHERE (user_id = ? AND other_user_id = ?)
               OR (user_id = ? AND other_user_id = ?)
        """, (me, receiver_id, receiver_id, me))
        poll_cursor = con.execute("""
            INSERT INTO message_polls (sender_id, receiver_id, question, multiple_answers)
            VALUES (?, ?, ?, ?)
        """, (me, receiver_id, question, 1 if multiple_answers else 0))
        poll_id = poll_cursor.lastrowid
        con.executemany(
            "INSERT INTO message_poll_options (poll_id, option_text) VALUES (?, ?)",
            [(poll_id, option) for option in options]
        )
        message_cursor = con.execute("""
            INSERT INTO messages (sender_id, receiver_id, text, poll_id)
            VALUES (?, ?, '[Опрос]', ?)
        """, (me, receiver_id, poll_id))
    return jsonify({"ok": True, "id": message_cursor.lastrowid, "poll_id": poll_id}), 201


@app.post("/api/messages/polls/<int:poll_id>/vote")
def vote_message_poll(poll_id):
    if "user_id" not in session:
        return jsonify({"error": "Войди в аккаунт"}), 401
    data = request.get_json(silent=True) or {}
    raw_option_ids = data.get("option_ids")
    if not isinstance(raw_option_ids, list):
        return jsonify({"error": "Некорректный список вариантов"}), 400
    try:
        option_ids = list(dict.fromkeys(int(value) for value in raw_option_ids))
    except (TypeError, ValueError):
        return jsonify({"error": "Некорректный вариант ответа"}), 400
    if len(option_ids) > 10:
        return jsonify({"error": "Слишком много вариантов"}), 400
    me = session["user_id"]
    with connect() as con:
        poll = con.execute("""
            SELECT sender_id, receiver_id, multiple_answers
            FROM message_polls WHERE id = ?
        """, (poll_id,)).fetchone()
        if not poll or me not in (poll[0], poll[1]):
            return jsonify({"error": "Опрос не найден"}), 404
        if option_ids and not poll[2] and len(option_ids) != 1:
            return jsonify({"error": "В этом опросе можно выбрать только один вариант"}), 400
        if option_ids:
            placeholders = ",".join("?" for _ in option_ids)
            valid = con.execute(
                f"SELECT id FROM message_poll_options WHERE poll_id = ? AND id IN ({placeholders})",
                (poll_id, *option_ids)
            ).fetchall()
            if len(valid) != len(option_ids):
                return jsonify({"error": "Вариант ответа не найден"}), 400
        con.execute("DELETE FROM message_poll_votes WHERE poll_id = ? AND user_id = ?", (poll_id, me))
        if option_ids:
            con.executemany(
                "INSERT INTO message_poll_votes (poll_id, option_id, user_id) VALUES (?, ?, ?)",
                [(poll_id, option_id, me) for option_id in option_ids]
            )
    return jsonify({"ok": True}), 200


def serialize_message_poll(con, poll_id, viewer_id):
    poll = con.execute(
        "SELECT id, question, multiple_answers FROM message_polls WHERE id = ?", (poll_id,)
    ).fetchone()
    if not poll:
        return None
    options = con.execute("""
        SELECT o.id, o.option_text, COUNT(v.id)
        FROM message_poll_options o
        LEFT JOIN message_poll_votes v ON v.option_id = o.id
        WHERE o.poll_id = ?
        GROUP BY o.id, o.option_text
        ORDER BY o.id
    """, (poll_id,)).fetchall()
    my_votes = [row[0] for row in con.execute(
        "SELECT option_id FROM message_poll_votes WHERE poll_id = ? AND user_id = ?",
        (poll_id, viewer_id)
    ).fetchall()]
    total_voters = con.execute(
        "SELECT COUNT(DISTINCT user_id) FROM message_poll_votes WHERE poll_id = ?", (poll_id,)
    ).fetchone()[0]
    return {
        "id": poll[0], "question": poll[1], "multiple_answers": bool(poll[2]),
        "options": [{"id": row[0], "text": row[1], "votes": row[2]} for row in options],
        "my_votes": my_votes, "total_votes": total_voters
    }


@app.get("/api/messages/history")
def message_history():
    if "user_id" not in session:
        return jsonify({"error": "Войди в аккаунт"}), 401

    chat_with_id = request.args.get("chat_with_id")
    limit_raw = request.args.get("limit", "50")
    before_id_raw = request.args.get("before_id")

    try:
        chat_with_id = int(chat_with_id)
        limit = int(limit_raw)
        before_id = int(before_id_raw) if before_id_raw is not None else None
    except (TypeError, ValueError):
        return jsonify({"error": "Некорректные параметры истории сообщений"}), 400

    if limit < 1 or (before_id is not None and before_id < 1):
        return jsonify({"error": "Некорректные параметры истории сообщений"}), 400
    limit = min(limit, 100)

    me = session["user_id"]
    if chat_with_id == me:
        return jsonify({"error": "Нельзя открыть личные заметки как обычный чат"}), 400

    with connect() as con:
        time_column = get_messages_time_column(con)
        before_clause = " AND m.id < ?" if before_id is not None else ""
        query_params = [
            me, me, chat_with_id,
            chat_with_id, me, me,
        ]
        if before_id is not None:
            query_params.append(before_id)
        query_params.append(limit + 1)
        rows = con.execute(f"""
            SELECT
                m.id,
                m.sender_id,
                m.receiver_id,
                m.text,
                m.{time_column} AS created_at,
                u.username,
                u.display_name,
                u.avatar,
                m.image_path,
                m.audio_path,
                m.poll_id,
                rm.id,
                rm.text,
                rm.image_path,
                COALESCE(ru.display_name, ru.username),
                ru.username,
                m.video_path
            FROM messages m
            JOIN users u ON u.id = m.sender_id
            LEFT JOIN messages rm
              ON rm.id = m.reply_to_id
             AND NOT EXISTS (
                 SELECT 1 FROM hidden_messages rhm
                 WHERE rhm.message_id = rm.id AND rhm.user_id = ?
             )
            LEFT JOIN users ru ON ru.id = rm.sender_id
            WHERE
                (
                    (m.sender_id = ? AND m.receiver_id = ?)
                    OR
                    (m.sender_id = ? AND m.receiver_id = ?)
                )
                AND NOT EXISTS (
                    SELECT 1 FROM hidden_messages hm
                    WHERE hm.message_id = m.id AND hm.user_id = ?
                )
                {before_clause}
            ORDER BY m.id DESC
            LIMIT ?
        """, query_params).fetchall()

        has_more = len(rows) > limit
        rows = rows[:limit]
        rows.reverse()
        polls_by_message = {
            row[0]: serialize_message_poll(con, row[10], me)
            for row in rows if row[10]
        }
        reactions_by_message = {}
        message_ids = [row[0] for row in rows]
        for offset in range(0, len(message_ids), 500):
            message_batch = message_ids[offset:offset + 500]
            placeholders = ",".join("?" for _ in message_batch)
            reaction_rows = con.execute(f"""
                SELECT r.message_id, r.emoji, r.user_id,
                       COALESCE(u.display_name, u.username) AS display_name
                FROM message_reactions r
                JOIN users u ON u.id = r.user_id
                WHERE r.message_id IN ({placeholders})
                ORDER BY r.created_at, r.id
            """, message_batch).fetchall()
            for message_id, emoji, user_id, display_name in reaction_rows:
                group = reactions_by_message.setdefault(message_id, {})
                item = group.setdefault(emoji, {"emoji": emoji, "count": 0, "reacted_by_me": False, "users": []})
                item["count"] += 1
                item["reacted_by_me"] = item["reacted_by_me"] or user_id == me
                item["users"].append(display_name or "Пользователь")

    messages = [
        {
            "id": row[0],
            "sender_id": row[1],
            "receiver_id": row[2],
            "text": row[3],
            "created_at": row[4],
            "username": row[5],
            "display_name": row[6] or row[5],
            "avatar": row[7] or "",
            "image_url": "/api/messages/image/" + row[8] if row[8] else None,
            "audio_url": "/api/messages/audio/" + row[9] if row[9] else None,
            "poll": polls_by_message.get(row[0]),
            "video_url": "/api/messages/video/" + row[16] if row[16] else None,
            "reactions": list(reactions_by_message.get(row[0], {}).values()),
            "reply_to": ({
                "id": row[11],
                "text": row[12],
                "image_url": "/api/messages/image/" + row[13] if row[13] else None,
                "display_name": row[14] or row[15] or "Пользователь",
            } if row[11] else None),
        }
        for row in rows
    ]
    return jsonify({
        "messages": messages,
        "has_more": has_more,
        "next_before_id": rows[0][0] if rows else None,
    }), 200



if __name__ == "__main__":
    init_db()
    app.run(host="127.0.0.1", port=5002, debug=False)
