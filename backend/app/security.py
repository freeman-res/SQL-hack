import base64
import binascii
import hashlib
import hmac
import json
import os
import time

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer


bearer = HTTPBearer(auto_error=False)
ROLES = ("admin", "agronomist", "operator", "engineer")


def secret() -> bytes:
    value = os.getenv("TOKEN_SECRET", "")
    if len(value) < 32:
        raise RuntimeError("TOKEN_SECRET должен содержать хотя бы 32 символа")
    return value.encode()


def encode_token(login: str, role: str, user_id: int | None = None) -> str:
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {"sub": login, "role": role, "iss": "agrodrone-db" if user_id is not None else "agrodrone-demo", "exp": int(time.time()) + 8 * 3600}
    if user_id is not None:
        payload["uid"] = user_id
    b64 = lambda value: base64.urlsafe_b64encode(json.dumps(value, separators=(",", ":")).encode()).rstrip(b"=").decode()
    raw = b64(header) + "." + b64(payload)
    signature = hmac.new(secret(), raw.encode(), hashlib.sha256).digest()
    return raw + "." + base64.urlsafe_b64encode(signature).rstrip(b"=").decode()


def decode_token(token: str) -> dict:
    try:
        header, body, supplied = token.split(".")
        raw = header + "." + body
        expected = hmac.new(secret(), raw.encode(), hashlib.sha256).digest()
        signature = base64.urlsafe_b64decode(supplied + "=" * (-len(supplied) % 4))
        if not hmac.compare_digest(expected, signature):
            raise ValueError("signature")
        metadata = json.loads(base64.urlsafe_b64decode(header + "=" * (-len(header) % 4)))
        payload = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
        if metadata != {"alg": "HS256", "typ": "JWT"} or payload["iss"] not in ("agrodrone-demo", "agrodrone-db"):
            raise ValueError("metadata")
        if payload["exp"] < time.time() or payload["role"] not in ROLES or not isinstance(payload["sub"], str):
            raise ValueError("expired")
        if payload["iss"] == "agrodrone-demo" and payload["sub"] != payload["role"]:
            raise ValueError("demo subject")
        if payload["iss"] == "agrodrone-db" and (type(payload.get("uid")) is not int or payload["uid"] < 1):
            raise ValueError("database user")
        return payload
    except (ValueError, KeyError, TypeError, UnicodeDecodeError, binascii.Error, json.JSONDecodeError) as exc:
        raise HTTPException(401, detail={"code": "unauthorized", "message": "Недействительный токен", "details": {}}) from exc


def current_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)) -> dict:
    if credentials is None:
        raise HTTPException(401, detail={"code": "unauthorized", "message": "Требуется вход", "details": {}})
    payload = decode_token(credentials.credentials)
    if (os.getenv("APP_MODE", "demo") == "postgres") != (payload["iss"] == "agrodrone-db"):
        raise HTTPException(401, detail={"code": "unauthorized", "message": "Токен другого режима", "details": {}})
    if payload["iss"] == "agrodrone-db":
        from .pg_auth import valid_token
        if not valid_token(payload):
            raise HTTPException(401, detail={"code": "unauthorized", "message": "Учётная запись недействительна", "details": {}})
    return payload


def allow(*roles: str):
    def dependency(user: dict = Depends(current_user)) -> dict:
        if user["role"] not in roles and user["role"] != "admin":
            raise HTTPException(403, detail={"code": "forbidden", "message": "Недостаточно прав", "details": {}})
        return user
    return dependency
