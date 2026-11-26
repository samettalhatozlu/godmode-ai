"""Kullanıcı ve oturum kayıtları (data/auth.db). Şifre ve oturum anahtarlarının yalnızca özetleri saklanır."""

import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta

from ..config import AUTH_DB_PATH

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'user')),
    password_hash TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    created_by INTEGER REFERENCES users(id),
    last_login_at TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
"""

PUBLIC_FIELDS = "id, username, full_name, role, is_active, created_at, last_login_at"


def _now() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


@contextmanager
def connect(db_path: str = AUTH_DB_PATH):
    """Bağlantıyı açar, şemayı garanti eder, işlemi onaylar ve bağlantıyı kapatır."""
    os.makedirs(os.path.dirname(db_path), exist_ok=True)
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.executescript(SCHEMA)
        yield conn
        conn.commit()
    finally:
        conn.close()


def count_users(db_path: str = AUTH_DB_PATH) -> int:
    with connect(db_path) as conn:
        return conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]


def find_user_by_username(username: str, db_path: str = AUTH_DB_PATH):
    with connect(db_path) as conn:
        row = conn.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
        return dict(row) if row else None


def get_user(user_id: int, db_path: str = AUTH_DB_PATH):
    with connect(db_path) as conn:
        row = conn.execute(f"SELECT {PUBLIC_FIELDS} FROM users WHERE id = ?", (user_id,)).fetchone()
        return dict(row) if row else None


def list_users(db_path: str = AUTH_DB_PATH) -> list:
    with connect(db_path) as conn:
        return [dict(r) for r in conn.execute(f"SELECT {PUBLIC_FIELDS} FROM users ORDER BY id")]


def insert_user(username: str, full_name: str, role: str, password_hash: str, created_by=None, db_path: str = AUTH_DB_PATH) -> int:
    with connect(db_path) as conn:
        cur = conn.execute(
            "INSERT INTO users (username, full_name, role, password_hash, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?)",
            (username, full_name, role, password_hash, _now(), created_by),
        )
        return cur.lastrowid


def update_password(user_id: int, password_hash: str, db_path: str = AUTH_DB_PATH) -> None:
    with connect(db_path) as conn:
        conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (password_hash, user_id))


def set_active(user_id: int, active: bool, db_path: str = AUTH_DB_PATH) -> None:
    with connect(db_path) as conn:
        conn.execute("UPDATE users SET is_active = ? WHERE id = ?", (1 if active else 0, user_id))
        if not active:
            conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))


def touch_login(user_id: int, db_path: str = AUTH_DB_PATH) -> None:
    with connect(db_path) as conn:
        conn.execute("UPDATE users SET last_login_at = ? WHERE id = ?", (_now(), user_id))


def create_session(token_hash: str, user_id: int, lifetime: timedelta, db_path: str = AUTH_DB_PATH) -> str:
    expires = (datetime.now() + lifetime).strftime("%Y-%m-%d %H:%M:%S")
    with connect(db_path) as conn:
        conn.execute("DELETE FROM sessions WHERE expires_at < ?", (_now(),))
        conn.execute("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
                     (token_hash, user_id, _now(), expires))
    return expires


def session_user(token_hash: str, db_path: str = AUTH_DB_PATH):
    with connect(db_path) as conn:
        row = conn.execute(
            f"""SELECT u.id, u.username, u.full_name, u.role, u.is_active, u.created_at, u.last_login_at
                FROM sessions s JOIN users u ON u.id = s.user_id
                WHERE s.token_hash = ? AND s.expires_at > ? AND u.is_active = 1""",
            (token_hash, _now()),
        ).fetchone()
        return dict(row) if row else None


def delete_session(token_hash: str, db_path: str = AUTH_DB_PATH) -> None:
    with connect(db_path) as conn:
        conn.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))


def delete_user_sessions(user_id: int, keep_token_hash: str = None, db_path: str = AUTH_DB_PATH) -> None:
    with connect(db_path) as conn:
        conn.execute("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?", (user_id, keep_token_hash or ""))
