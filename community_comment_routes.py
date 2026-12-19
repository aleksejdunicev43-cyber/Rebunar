import sqlite3

from flask import jsonify, request, session


def register_community_comment_routes(app, connect):
    """Register a small, post-scoped discussion API (not a private messenger)."""

    def ensure_comment_table(con):
        con.execute("""
            CREATE TABLE IF NOT EXISTS post_comments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                post_id INTEGER NOT NULL,
                user_id INTEGER NOT NULL,
                body TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT
            )
        """)
        con.execute("""
            CREATE INDEX IF NOT EXISTS idx_post_comments_post_id_id
            ON post_comments(post_id, id DESC)
        """)
        con.execute("""
            CREATE INDEX IF NOT EXISTS idx_post_comments_user_created
            ON post_comments(user_id, created_at)
        """)

    def comment_payload(row, current_user_id):
        item = dict(row)
        owner_id = item.pop("owner_id")
        item["is_owner"] = current_user_id is not None and owner_id == current_user_id
        return item

    @app.get("/api/posts/<int:post_id>/comments")
    def list_post_comments(post_id):
        try:
            limit = min(50, max(1, int(request.args.get("limit", 30))))
            before_id = int(request.args["before_id"]) if request.args.get("before_id") else None
        except (TypeError, ValueError):
            return jsonify({"error": "Некорректные параметры комментариев"}), 400

        with connect() as con:
            con.row_factory = sqlite3.Row
            ensure_comment_table(con)
            if not con.execute("SELECT 1 FROM posts WHERE id = ?", (post_id,)).fetchone():
                return jsonify({"error": "Публикация не найдена"}), 404

            sql = """
                SELECT c.id, c.post_id, c.body, c.created_at, c.updated_at,
                       c.user_id AS owner_id, u.username AS author, u.avatar AS avatar
                FROM post_comments c
                LEFT JOIN users u ON u.id = c.user_id
                WHERE c.post_id = ?
            """
            params = [post_id]
            if before_id is not None:
                sql += " AND c.id < ?"
                params.append(before_id)
            sql += " ORDER BY c.id DESC LIMIT ?"
            params.append(limit + 1)
            rows = con.execute(sql, params).fetchall()

        has_more = len(rows) > limit
        rows = rows[:limit]
        current_user_id = session.get("user_id")
        return jsonify({
            "comments": [comment_payload(row, current_user_id) for row in rows],
            "has_more": has_more,
            "next_before_id": rows[-1]["id"] if has_more and rows else None
        })

    @app.post("/api/posts/<int:post_id>/comments")
    def create_post_comment(post_id):
        if "user_id" not in session:
            return jsonify({"error": "Войди в аккаунт, чтобы комментировать"}), 401

        data = request.get_json(silent=True) or {}
        body = str(data.get("text", "")).strip()
        if not body:
            return jsonify({"error": "Комментарий не может быть пустым"}), 400
        if len(body) > 3000:
            return jsonify({"error": "Комментарий не должен превышать 3000 символов"}), 413

        with connect() as con:
            con.row_factory = sqlite3.Row
            ensure_comment_table(con)
            if not con.execute("SELECT 1 FROM posts WHERE id = ?", (post_id,)).fetchone():
                return jsonify({"error": "Публикация не найдена"}), 404

            recent = con.execute("""
                SELECT COUNT(*) FROM post_comments
                WHERE user_id = ? AND created_at >= datetime('now', '-1 minute')
            """, (session["user_id"],)).fetchone()[0]
            if recent >= 5:
                return jsonify({"error": "Слишком часто. Подожди минуту перед следующим комментарием."}), 429

            cur = con.execute("""
                INSERT INTO post_comments (post_id, user_id, body)
                VALUES (?, ?, ?)
            """, (post_id, session["user_id"], body))
            comment_id = cur.lastrowid
            row = con.execute("""
                SELECT c.id, c.post_id, c.body, c.created_at, c.updated_at,
                       c.user_id AS owner_id, u.username AS author, u.avatar AS avatar
                FROM post_comments c
                LEFT JOIN users u ON u.id = c.user_id
                WHERE c.id = ?
            """, (comment_id,)).fetchone()

        return jsonify(comment_payload(row, session["user_id"])), 201

    @app.put("/api/comments/<int:comment_id>")
    def update_post_comment(comment_id):
        if "user_id" not in session:
            return jsonify({"error": "Войди в аккаунт, чтобы редактировать комментарий"}), 401

        data = request.get_json(silent=True) or {}
        body = str(data.get("text", "")).strip()
        if not body:
            return jsonify({"error": "Комментарий не может быть пустым"}), 400
        if len(body) > 3000:
            return jsonify({"error": "Комментарий не должен превышать 3000 символов"}), 413

        with connect() as con:
            con.row_factory = sqlite3.Row
            ensure_comment_table(con)
            row = con.execute(
                "SELECT user_id FROM post_comments WHERE id = ?", (comment_id,)
            ).fetchone()
            if not row:
                return jsonify({"error": "Комментарий не найден"}), 404
            if row["user_id"] != session["user_id"]:
                return jsonify({"error": "Можно редактировать только свои комментарии"}), 403
            con.execute("""
                UPDATE post_comments SET body = ?, updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            """, (body, comment_id))
            updated = con.execute("""
                SELECT c.id, c.post_id, c.body, c.created_at, c.updated_at,
                       c.user_id AS owner_id, u.username AS author, u.avatar AS avatar
                FROM post_comments c
                LEFT JOIN users u ON u.id = c.user_id
                WHERE c.id = ?
            """, (comment_id,)).fetchone()

        return jsonify(comment_payload(updated, session["user_id"]))

    @app.delete("/api/comments/<int:comment_id>")
    def delete_post_comment(comment_id):
        if "user_id" not in session:
            return jsonify({"error": "Войди в аккаунт, чтобы удалить комментарий"}), 401

        with connect() as con:
            ensure_comment_table(con)
            row = con.execute(
                "SELECT user_id FROM post_comments WHERE id = ?", (comment_id,)
            ).fetchone()
            if not row:
                return jsonify({"error": "Комментарий не найден"}), 404
            if row[0] != session["user_id"]:
                return jsonify({"error": "Можно удалять только свои комментарии"}), 403
            con.execute("DELETE FROM post_comments WHERE id = ?", (comment_id,))

        return jsonify({"deleted": True, "id": comment_id})
