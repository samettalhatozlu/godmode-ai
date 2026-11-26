"""
Kimlik doğrulama için saf güvenlik fonksiyonları.

- Şifreler düz metin olarak saklanmaz: PBKDF2-HMAC-SHA256 (rastgele tuz, 310.000 tekrar) ile özetlenir.
- Karşılaştırmalar zamanlama saldırılarına karşı sabit sürede yapılır.
- Oturum anahtarları kriptografik rastgele üretilir.
"""

import hashlib
import hmac
import re
import secrets

PBKDF2_ITERATIONS = 310_000
PASSWORD_MIN_LENGTH = 10
USERNAME_PATTERN = re.compile(r"^[a-z0-9._-]{3,32}$")


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), PBKDF2_ITERATIONS).hex()
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt}${digest}"


def verify_password(password: str, stored: str) -> bool:
    try:
        algorithm, iterations, salt, digest = stored.split("$")
    except (AttributeError, ValueError):
        return False
    if algorithm != "pbkdf2_sha256":
        return False
    candidate = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), int(iterations)).hex()
    return hmac.compare_digest(candidate, digest)


def password_problems(password: str) -> list:
    """Şifre kuralına uymayan noktaları sade Türkçe ile döndürür; boş liste şifrenin uygun olduğunu gösterir."""
    problems = []
    if len(password or "") < PASSWORD_MIN_LENGTH:
        problems.append(f"en az {PASSWORD_MIN_LENGTH} karakter olmalı")
    if not re.search(r"[A-ZÇĞİÖŞÜ]", password or ""):
        problems.append("en az bir büyük harf içermeli")
    if not re.search(r"[a-zçğıöşü]", password or ""):
        problems.append("en az bir küçük harf içermeli")
    if not re.search(r"\d", password or ""):
        problems.append("en az bir rakam içermeli")
    if not re.search(r"[^A-Za-z0-9ÇĞİÖŞÜçğıöşü]", password or ""):
        problems.append("en az bir özel karakter (! ? . * gibi) içermeli")
    return problems


def normalize_username(username: str) -> str:
    return (username or "").strip().lower()


def is_valid_username(username: str) -> bool:
    return bool(USERNAME_PATTERN.match(username or ""))


def new_session_token() -> str:
    return secrets.token_urlsafe(32)


def token_digest(token: str) -> str:
    """Oturum anahtarının yalnızca özeti saklanır; veritabanı sızsa bile oturumlar ele geçirilemez."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()
