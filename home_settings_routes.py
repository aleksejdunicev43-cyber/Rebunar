from flask import jsonify, request, session
import json


def register_home_settings_routes(app, connect, base):
    """Account-scoped settings for the Rebunar home workspace."""
    with connect() as con:
        con.execute("""
            CREATE TABLE IF NOT EXISTS home_workspace_settings (
                user_id INTEGER PRIMARY KEY,
                layout_json TEXT,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
        """)

    @app.get("/api/home/settings")
    def get_home_settings():
        user_id = session.get("user_id")
        if not user_id:
            return jsonify({"logged_in": False, "layout": None}), 200
        with connect() as con:
            row = con.execute(
                "SELECT layout_json FROM home_workspace_settings WHERE user_id = ?",
                (user_id,)
            ).fetchone()
        layout_json = row[0] if row else None
        layout = None
        if layout_json:
            try:
                layout = json.loads(layout_json)
            except (TypeError, ValueError):
                layout = None
        return jsonify({
            "logged_in": True,
            "layout": layout
        }), 200

    @app.put("/api/home/layout")
    def save_home_layout():
        user_id = session.get("user_id")
        if not user_id:
            return jsonify({"error": "Необходимо войти в аккаунт"}), 401
        data = request.get_json(silent=True) or {}
        layout = data.get("layout")
        if not isinstance(layout, dict):
            return jsonify({"error": "Некорректная раскладка рабочего стола"}), 400
        encoded = json.dumps(layout, ensure_ascii=False, separators=(",", ":"))
        if len(encoded.encode("utf-8")) > 65536:
            return jsonify({"error": "Настройки рабочего стола слишком велики"}), 413
        with connect() as con:
            con.execute("""
                INSERT INTO home_workspace_settings (user_id, layout_json, updated_at)
                VALUES (?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT(user_id) DO UPDATE SET
                    layout_json = excluded.layout_json,
                    updated_at = CURRENT_TIMESTAMP
            """, (user_id, encoded))
        return jsonify({"ok": True}), 200
