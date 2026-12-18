import uuid
from pathlib import Path
from flask import jsonify, request, send_from_directory, session


def register_message_routes(app, connect, BASE, get_messages_time_column):
    """Register private messaging, media, reactions, polls and history endpoints."""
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

