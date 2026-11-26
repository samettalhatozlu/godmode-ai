"""
Kimlik doğrulama iş akışları: giriş, çıkış, oturum kontrolü, kullanıcı oluşturma ve şifre değiştirme.

- Yalnızca yönetici rolündeki kullanıcı yeni kullanıcı oluşturabilir ve hesapları açıp kapatabilir.
- Aynı kullanıcı adı veya IP adresinden art arda hatalı girişler kısa süreliğine kilitlenir.
- Hata mesajları, kullanıcı adının var olup olmadığını ele vermeyecek biçimde ortaktır.
"""

import threading
import time
from datetime import timedelta

from ..config import LOGIN_LOCK_MINUTES, LOGIN_MAX_FAILURES, REMEMBER_ME_DAYS, SESSION_HOURS
from ..domain.security import (
    hash_password,
    is_valid_username,
    new_session_token,
    normalize_username,
    password_problems,
    token_digest,
    verify_password,
)
from ..infrastructure import auth_store

ROLES = {"admin": "Yönetici", "user": "Kullanıcı"}
_failures = {}
_lock = threading.Lock()


class AuthError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


def _is_locked(key: str) -> bool:
    with _lock:
        entry = _failures.get(key)
        return bool(entry and entry["count"] >= LOGIN_MAX_FAILURES and time.time() - entry["last"] < LOGIN_LOCK_MINUTES * 60)


def _register_failure(key: str) -> None:
    with _lock:
        entry = _failures.get(key)
        if not entry or time.time() - entry["last"] > LOGIN_LOCK_MINUTES * 60:
            entry = {"count": 0, "last": 0.0}
        entry["count"] += 1
        entry["last"] = time.time()
        _failures[key] = entry


def public_user(user: dict) -> dict:
    return {
        "id": user["id"],
        "username": user["username"],
        "full_name": user["full_name"],
        "role": user["role"],
        "role_label": ROLES.get(user["role"], user["role"]),
        "is_active": bool(user["is_active"]),
        "created_at": user["created_at"],
        "last_login_at": user.get("last_login_at"),
    }


def login(username: str, password: str, remember: bool, client_ip: str) -> tuple:
    """Başarılı girişte (oturum anahtarı, geçerlilik süresi saniye, kullanıcı) döndürür."""
    username = normalize_username(username)
    keys = (f"u:{username}", f"ip:{client_ip}")
    if any(_is_locked(k) for k in keys):
        raise AuthError(f"Çok fazla hatalı deneme yapıldı. {LOGIN_LOCK_MINUTES} dakika sonra tekrar deneyin.", 429)
    user = auth_store.find_user_by_username(username)
    if not user or not user["is_active"] or not verify_password(password or "", user["password_hash"]):
        for k in keys:
            _register_failure(k)
        raise AuthError("Kullanıcı adı veya şifre hatalı.", 401)
    with _lock:
        for k in keys:
            _failures.pop(k, None)
    lifetime = timedelta(days=REMEMBER_ME_DAYS) if remember else timedelta(hours=SESSION_HOURS)
    token = new_session_token()
    auth_store.create_session(token_digest(token), user["id"], lifetime)
    auth_store.touch_login(user["id"])
    return token, int(lifetime.total_seconds()), public_user(auth_store.get_user(user["id"]))


def logout(token: str) -> None:
    if token:
        auth_store.delete_session(token_digest(token))


def current_user(token: str):
    if not token:
        return None
    user = auth_store.session_user(token_digest(token))
    return public_user(user) if user else None


def create_user(actor: dict, full_name: str, username: str, password: str, role: str = "user", created_by_cli: bool = False) -> dict:
    if not created_by_cli and (not actor or actor["role"] != "admin"):
        raise AuthError("Yeni kullanıcıyı yalnızca yönetici oluşturabilir.", 403)
    full_name = (full_name or "").strip()
    username = normalize_username(username)
    if len(full_name) < 3:
        raise AuthError("Ad soyad en az 3 karakter olmalı.")
    if not is_valid_username(username):
        raise AuthError("Kullanıcı adı 3-32 karakter olmalı; yalnızca küçük harf, rakam, nokta, alt çizgi ve tire içerebilir.")
    if role not in ROLES:
        raise AuthError("Geçersiz rol.")
    problems = password_problems(password)
    if problems:
        raise AuthError("Şifre " + ", ".join(problems) + ".")
    if auth_store.find_user_by_username(username):
        raise AuthError("Bu kullanıcı adı zaten kullanılıyor.")
    user_id = auth_store.insert_user(username, full_name, role, hash_password(password), None if created_by_cli else actor["id"])
    return public_user(auth_store.get_user(user_id))


def list_users(actor: dict) -> list:
    if actor["role"] != "admin":
        raise AuthError("Kullanıcı listesini yalnızca yönetici görebilir.", 403)
    return [public_user(u) for u in auth_store.list_users()]


def set_user_active(actor: dict, user_id: int, active: bool) -> dict:
    if actor["role"] != "admin":
        raise AuthError("Hesapları yalnızca yönetici açıp kapatabilir.", 403)
    if user_id == actor["id"]:
        raise AuthError("Kendi hesabınızı kapatamazsınız.")
    if not auth_store.get_user(user_id):
        raise AuthError("Kullanıcı bulunamadı.", 404)
    auth_store.set_active(user_id, active)
    return public_user(auth_store.get_user(user_id))


def change_password(actor: dict, current_password: str, new_password: str, token: str) -> None:
    user = auth_store.find_user_by_username(actor["username"])
    if not user or not verify_password(current_password or "", user["password_hash"]):
        raise AuthError("Mevcut şifre hatalı.", 401)
    problems = password_problems(new_password)
    if problems:
        raise AuthError("Yeni şifre " + ", ".join(problems) + ".")
    auth_store.update_password(user["id"], hash_password(new_password))
    # Şifre değişince diğer cihazlardaki oturumlar kapatılır
    auth_store.delete_user_sessions(user["id"], keep_token_hash=token_digest(token))
