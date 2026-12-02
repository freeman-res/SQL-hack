"""Application users kept in agro.users; DB LOGIN credentials stay server-side."""
import hashlib
import hmac
import os
import secrets


ITERATIONS = 310_000


def hash_password(password: str) -> str:
    if not password:
        raise ValueError("Пароль не должен быть пустым")
    salt = secrets.token_bytes(16)
    hashed = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, ITERATIONS)
    return f"pbkdf2_sha256${ITERATIONS}${salt.hex()}${hashed.hex()}"


def verify_password(password: str, encoded: str) -> bool:
    try:
        algorithm, count, salt, expected = encoded.split("$")
        if algorithm != "pbkdf2_sha256" or not 100_000 <= int(count) <= 1_000_000:
            return False
        actual = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), int(count))
        return hmac.compare_digest(actual, bytes.fromhex(expected))
    except (TypeError, ValueError):
        return False


def user_row(login: str | None = None, user_id: int | None = None):
    import psycopg
    from psycopg.rows import dict_row

    if login is None and user_id is None:
        raise ValueError("Укажи login или user_id")
    with psycopg.connect(os.environ["DATABASE_URL"], row_factory=dict_row) as conn:
        return conn.execute("""
            SELECT u.id,u.login,u.password_hash,u.active,u.agronomist_id,
                   array_agg(r.code ORDER BY r.code) AS roles
            FROM agro.users u
            JOIN agro.user_roles ur ON ur.user_id=u.id
            JOIN agro.roles r ON r.id=ur.role_id
            WHERE u.login=%s OR u.id=%s
            GROUP BY u.id
        """, (login, user_id)).fetchone()


def authenticate(login: str, password: str):
    user = user_row(login=login)
    return user if user and user["active"] and verify_password(password, user["password_hash"]) else None


def valid_token(payload: dict) -> bool:
    user = user_row(user_id=payload["uid"])
    return bool(user and user["active"] and user["login"] == payload["sub"]
                and payload["role"] in user["roles"])
