from __future__ import annotations

import os
import secrets
import uuid
import psycopg
from datetime import date, datetime, timezone
from pathlib import Path
import hashlib
import logging
import tempfile
from typing import Literal

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from .analytics import field_risk, inspection_comparison, task_before_after, task_status_as_of
from .recommendations import build_recommendations
from .demo_seed import seed_demo
from .schemas import FlightCreate, ImageCreate, InspectionCreate, LoginRequest, ObservationCreate, StatusChange, TaskCreate
from .security import ROLES, allow, current_user, encode_token, secret
from .store import DemoStore, now

app = FastAPI(title="AgroDrone Intelligence API", version="0.2.0", description="API с демонстрационным и PostgreSQL режимами.")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in os.getenv(
        "FRONTEND_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
    ).split(",") if origin.strip()],
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.exception_handler(HTTPException)
async def http_error(request: Request, exc: HTTPException):
    body = exc.detail if isinstance(exc.detail, dict) else {"code": "http_error", "message": str(exc.detail), "details": {}}
    return JSONResponse(status_code=exc.status_code, content=body)


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    # Do not echo request values (passwords, non-finite numbers) in validation errors.
    details = [{k: v for k, v in error.items() if k in ("loc", "msg", "type")} for error in exc.errors()]
    return JSONResponse(status_code=422, content={"code": "validation_error", "message": "Некорректные данные", "details": details})


def fail(status: int, code: str, message: str):
    raise HTTPException(status, detail={"code": code, "message": message, "details": {}})


def store(request: Request, user: dict = Depends(current_user)) -> DemoStore:
    if os.getenv("APP_MODE", "demo") == "postgres":
        from .pg_store import PostgresStore
        return PostgresStore()
    return request.app.state.store


def demo_write_only(s):
    if getattr(s, "postgres", False):
        fail(500, "integration_error", "Операция PostgreSQL не подключена")


@app.exception_handler(psycopg.Error)
async def database_error(request: Request, exc: psycopg.Error):
    state = exc.sqlstate or ""
    if isinstance(exc, psycopg.OperationalError) or state.startswith("08"):
        status, code = 503, "database_unavailable"
    else:
        status, code = {
            "23505": (409, "conflict"), "23503": (409, "conflict"), "23001": (409, "conflict"),
            "23514": (409, "conflict"), "23502": (422, "validation_error"),
            "22003": (422, "validation_error"), "22P02": (422, "validation_error"),
            "42501": (403, "forbidden"), "P0002": (404, "not_found"),
        }.get(state, (500, "database_error"))
    return JSONResponse(status_code=status, content={"code": code,
        "message": "База данных недоступна" if status == 503 else "Операция отклонена базой данных", "details": {}})


def pg_mutate(s, actor_id, action):
    # The context rolls back before the shared handler formats SQL errors.
    with s.transaction(actor_id) as connection:
        return action(connection)


def pg_item(collection, identifier):
    from .pg_store import PostgresStore
    return PostgresStore().get(collection, identifier)


@app.on_event("startup")
def startup():
    mode = os.getenv("APP_MODE", "demo")
    secret()
    if mode == "postgres":
        from .pg_store import PostgresStore
        PostgresStore.verify()
        from .analysis_jobs import start_recovery
        start_recovery()
        return
    if mode != "demo":
        raise RuntimeError("APP_MODE должен быть demo или postgres")
    app.state.store = DemoStore()
    if os.getenv("DEMO_SEED") == "1":
        seed_demo(app.state.store)


@app.on_event("shutdown")
def shutdown():
    if os.getenv("APP_MODE", "demo") == "postgres":
        from .db import close_pool
        close_pool()


def page(items: list[dict], limit: int, offset: int) -> dict:
    return {"items": items[offset:offset+limit], "total": len(items), "limit": limit, "offset": offset}


def ordering(items):
    return sorted(items, key=lambda x: x["id"])


MAX_IMAGE_BYTES = 25 * 1024 * 1024
IMAGE_TYPES = {"jpg": "image/jpeg", "png": "image/png", "tif": "image/tiff"}
logger = logging.getLogger(__name__)


def image_kind(header: bytes) -> str | None:
    if header.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if header.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if header.startswith((b"II*\x00", b"MM\x00*", b"II+\x00", b"MM\x00+")):
        return "tif"
    return None


def upload_root() -> Path:
    project_root = Path(__file__).resolve().parents[2]
    configured = Path(os.getenv("IMAGE_UPLOAD_DIR", "runtime/uploads"))
    return (configured if configured.is_absolute() else project_root / configured).resolve()


def uploaded_image_path(item: dict) -> Path | None:
    # A legacy JSON path is never sufficient to claim or remove a managed upload.
    path = item["file_path"]
    parts = path.split("/")
    if len(parts) != 3 or parts[0] != "uploads" or parts[1] != str(item["flight_id"]):
        return None
    name = parts[2].split(".")
    if len(name) != 2 or len(name[0]) != 64 or any(c not in "0123456789abcdef" for c in name[0]) or name[1] not in IMAGE_TYPES:
        return None
    if (item.get("sha256") != name[0] or item.get("content_type") != IMAGE_TYPES[name[1]]
            or not isinstance(item.get("size_bytes"), int) or item["size_bytes"] < 1):
        return None
    return upload_root() / parts[1] / parts[2]


def image_response(item: dict, observation_count: int = 0) -> dict:
    item = {"original_name": None, "size_bytes": None, "content_type": None,
            "sha256": None, "uploaded_at": None} | item
    path = uploaded_image_path(item)
    if path is None or not path.is_file():
        return item | {"download_url": None, "observation_count": observation_count}
    return item | {"download_url": f'/api/v1/images/{item["id"]}/file', "observation_count": observation_count}


@app.get("/health")
def health():
    if os.getenv("APP_MODE", "demo") == "postgres":
        from .pg_store import PostgresStore
        try:
            PostgresStore.verify()
        except Exception:
            fail(503, "database_unavailable", "База данных недоступна или импорт не завершён")
        return {"status": "ok", "mode": "postgres", "database": "connected", "writes": "enabled"}
    return {"status": "ok", "mode": "demo", "database": "not_connected"}


@app.post("/api/v1/auth/login")
def login(payload: LoginRequest):
    if os.getenv("APP_MODE", "demo") == "postgres":
        from .pg_auth import authenticate
        user = authenticate(payload.login, payload.password)
        if not user:
            fail(401, "unauthorized", "Неверные учётные данные")
        role = "admin" if "admin" in user["roles"] else "agronomist" if "agronomist" in user["roles"] else user["roles"][0]
        return {"access_token": encode_token(user["login"], role, user["id"]), "token_type": "bearer", "expires_in": 28800}
    role = payload.login.lower()
    if role not in ROLES or not (password := os.getenv("DEMO_PASSWORD_" + role.upper())) or not secrets.compare_digest(password.encode("utf-8"), payload.password.encode("utf-8")):
        fail(401, "unauthorized", "Неверные учётные данные")
    return {"access_token": encode_token(role, role), "token_type": "bearer", "expires_in": 28800}


@app.get("/api/v1/auth/me")
def me(user: dict = Depends(current_user)):
    return {"login": user["sub"], "roles": [user["role"]]}


@app.get("/api/v1/fields")
def fields(limit: int = Query(100, ge=1, le=100), offset: int = Query(0, ge=0), farm_id: int | None = None,
           crop_id: int | None = None,
           s: DemoStore = Depends(store), user: dict = Depends(current_user)):
    return page(ordering([f for f in s.fields.values() if (farm_id is None or f["farm_id"] == farm_id)
                          and (crop_id is None or f["crop_id"] == crop_id)]), limit, offset)


@app.get("/api/v1/fields/{field_id}")
def field(field_id: int, s: DemoStore = Depends(store), user: dict = Depends(current_user)):
    return s.get("fields", field_id) or fail(404, "not_found", "Поле не найдено")


@app.get("/api/v1/fields/{field_id}/ndvi-history")
def ndvi_history(field_id: int, as_of: date | None = None, s: DemoStore = Depends(store), user: dict = Depends(current_user)):
    field(field_id, s, user)
    rows = []
    for flight in sorted(s.flights.values(), key=lambda f: f["started_at"]):
        if flight["field_id"] != field_id or flight["status"] != "completed" or (as_of and flight["started_at"][:10] > as_of.isoformat()):
            continue
        image_ids = {i["id"] for i in s.images.values() if i["flight_id"] == flight["id"]}
        values = [o["ndvi"] for o in s.observations.values() if o["image_id"] in image_ids and o["quality"] != "retake" and o["ndvi"] is not None]
        rows.append({"flight_id": flight["id"], "flight_code": flight["code"], "started_at": flight["started_at"],
                     "mean_ndvi": sum(values)/len(values) if values else None, "valid_count": len(values), "threshold": .35})
    return rows


@app.get("/api/v1/fields/{field_id}/timeline")
def timeline(field_id: int, s: DemoStore = Depends(store), user: dict = Depends(current_user)):
    field(field_id, s, user)
    events = ([{"type": "flight", "at": x["started_at"], "id": x["id"]} for x in s.flights.values() if x["field_id"] == field_id]
              + [{"type": "task", "at": x["created_at"], "id": x["id"]} for x in s.tasks.values() if x["field_id"] == field_id]
              + [{"type": "inspection", "at": x["inspected_on"], "id": x["id"]} for x in s.inspections.values() if x["field_id"] == field_id])
    return sorted(events, key=lambda e: e["at"])


@app.get("/api/v1/flights")
def flights(limit: int = Query(100, ge=1, le=100), offset: int = Query(0, ge=0), field_id: int | None = None,
            status: str | None = None, sort_by: Literal["id", "started_at", "code"] = "id",
            sort_order: Literal["asc", "desc"] = "asc",
            s: DemoStore = Depends(store), user: dict = Depends(current_user)):
    rows = [f | {"image_count": sum(i["flight_id"] == f["id"] for i in s.images.values())}
            for f in s.flights.values() if (field_id is None or f["field_id"] == field_id)
            and (status is None or f["status"] == status)]
    return page(sorted(rows, key=lambda row: (row[sort_by], row["id"]), reverse=sort_order == "desc"), limit, offset)


@app.post("/api/v1/flights", status_code=201)
def create_flight(payload: FlightCreate, s: DemoStore = Depends(store), user: dict = Depends(allow("operator"))):
    if getattr(s, "postgres", False):
        field(payload.field_id, s, user)
        code = "API-F-" + uuid.uuid4().hex[:16]
        def insert(connection):
            row = connection.execute("""
                INSERT INTO agro.flights(code,field_id,drone_id,pilot_id,started_at,ended_at,status,route_code)
                SELECT %s,%s,d.id,p.id,%s,%s,%s,%s FROM agro.drones d CROSS JOIN agro.pilots p
                WHERE d.code=%s AND p.full_name=%s RETURNING id
            """, (code,payload.field_id,payload.started_at,payload.ended_at,
                  payload.status.value,payload.route_code,payload.drone_code,payload.pilot_name)).fetchone()
            if row is None:
                fail(404,"not_found","Дрон или пилот не найден")
            return row["id"]
        return pg_item("flights",pg_mutate(s,user["uid"],insert))
    demo_write_only(s)
    field(payload.field_id, s, user)
    if payload.drone_code not in [d["code"] for d in s.drones.values()]:
        fail(404, "not_found", "Дрон не найден")
    data = payload.model_dump(mode="json")
    return s.add("flights", data, "РЕЙС")


@app.get("/api/v1/flights/{flight_id}")
def flight(flight_id: int, s: DemoStore = Depends(store), user: dict = Depends(current_user)):
    item = s.get("flights", flight_id)
    if not item:
        fail(404, "not_found", "Рейс не найден")
    return item | {"images": [image_response(i, sum(o["image_id"] == i["id"] for o in s.observations.values()))
                              for i in ordering([i for i in s.images.values() if i["flight_id"] == flight_id])]}


@app.post("/api/v1/flights/{flight_id}/images", status_code=201)
def create_image(flight_id: int, payload: ImageCreate, s: DemoStore = Depends(store), user: dict = Depends(allow("operator"))):
    if getattr(s, "postgres", False):
        flight(flight_id, s, user)
        identifier = pg_mutate(s,user["uid"],lambda connection: connection.execute("""
            INSERT INTO agro.image_records(flight_id,file_path,captured_at,archive_folder)
            VALUES (%s,%s,%s,%s) RETURNING id
        """, (flight_id,payload.file_path,payload.captured_at,payload.archive_folder)).fetchone()["id"])
        return image_response(pg_item("images",identifier))
    demo_write_only(s)
    parent = flight(flight_id, s, user)
    if parent["status"] == "cancelled":
        fail(409, "conflict", "Отменённый рейс не имеет снимков")
    if any(i["file_path"] == payload.file_path for i in s.images.values()):
        fail(409, "conflict", "Путь снимка уже зарегистрирован")
    return image_response(s.add("images", payload.model_dump(mode="json") | {"flight_id": flight_id}))


@app.post("/api/v1/flights/{flight_id}/images/upload", status_code=201)
async def upload_image(flight_id: int, file: UploadFile = File(...), captured_at: datetime = Form(...),
                       s: DemoStore = Depends(store), user: dict = Depends(allow("operator"))):
    parent = flight(flight_id, s, user)
    if parent["status"] == "cancelled":
        fail(409, "conflict", "Отменённый рейс не имеет снимков")
    if captured_at.tzinfo is None:
        fail(422, "validation_error", "captured_at должен содержать часовой пояс")
    original_name = (file.filename or "").replace("\\", "/").split("/")[-1]
    if (not original_name or len(original_name) > 255 or
            any(ord(char) < 32 or ord(char) == 127 for char in original_name)):
        fail(422, "validation_error", "Некорректное имя файла")
    extension = Path(original_name).suffix.lower().lstrip(".")
    if extension not in ("jpg", "jpeg", "png", "tif", "tiff"):
        fail(415, "unsupported_media_type", "Допустимы JPG, PNG и TIF/TIFF")
    folder = upload_root() / str(flight_id)
    folder.mkdir(parents=True, exist_ok=True)
    temp_path = None
    target = None
    linked = False
    committed = False
    try:
        with tempfile.NamedTemporaryFile(dir=folder, prefix=".upload-", delete=False) as output:
            temp_path = Path(output.name)
            digest = hashlib.sha256()
            size = 0
            header = b""
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_IMAGE_BYTES:
                    fail(413, "file_too_large", "Файл больше 25 МиБ")
                header = (header + chunk)[:8]
                digest.update(chunk)
                output.write(chunk)
        kind = image_kind(header)
        expected = "jpg" if extension == "jpeg" else "tif" if extension == "tiff" else extension
        if kind is None or kind != expected:
            fail(415, "unsupported_media_type", "Содержимое файла не соответствует JPG, PNG или TIFF")
        target = folder / f"{digest.hexdigest()}.{kind}"
        relative = f"uploads/{flight_id}/{target.name}"
        if target.exists() or any(i["file_path"] == relative for i in s.images.values()):
            fail(409, "duplicate_image", "Этот снимок уже загружен для вылета")
        try:
            os.link(temp_path, target)  # Atomic, fails if another upload got there first.
            linked = True
        except PermissionError:
            # Some Windows volumes and sandboxes disallow hard links. Exclusive
            # creation still prevents a concurrent upload replacing this file.
            with target.open("xb") as destination:
                linked = True
                with temp_path.open("rb") as source:
                    while chunk := source.read(1024 * 1024):
                        destination.write(chunk)
        if getattr(s, "postgres", False):
            identifier = pg_mutate(s, user["uid"], lambda connection: connection.execute("""
                INSERT INTO agro.image_records(flight_id,file_path,captured_at,original_name,
                                               size_bytes,content_type,sha256,uploaded_at,uploaded_by)
                VALUES (%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),%s) RETURNING id,uploaded_at
            """, (flight_id, relative, captured_at.astimezone(timezone.utc), original_name,
                  size, IMAGE_TYPES[kind], digest.hexdigest(),user["uid"])).fetchone())
            committed = True
            item = {"id": identifier["id"], "flight_id": flight_id, "file_path": relative,
                    "captured_at": captured_at.astimezone(timezone.utc).isoformat(),
                    "archive_folder": None, "original_name": original_name, "size_bytes": size,
                    "content_type": IMAGE_TYPES[kind], "sha256": digest.hexdigest(),
                    "uploaded_at": identifier["uploaded_at"].isoformat(),"uploaded_by":user["uid"]}
        else:
            item = s.add("images", {"flight_id": flight_id, "file_path": relative,
                                    "captured_at": captured_at.astimezone(timezone.utc).isoformat(),
                                    "archive_folder": None, "original_name": original_name,
                                    "size_bytes": size, "content_type": IMAGE_TYPES[kind],
                                    "sha256": digest.hexdigest(), "uploaded_at": now()})
            committed = True
        return image_response(item)
    except FileExistsError:
        fail(409, "duplicate_image", "Этот снимок уже загружен для вылета")
    except Exception:
        if linked and not committed and target is not None:
            target.unlink(missing_ok=True)
        raise
    finally:
        if temp_path is not None:
            temp_path.unlink(missing_ok=True)
        await file.close()


@app.get("/api/v1/images/{image_id}/file")
def download_image(image_id: int, s: DemoStore = Depends(store), user: dict = Depends(current_user)):
    item = s.get("images", image_id)
    if item is None:
        fail(404, "not_found", "Снимок не найден")
    path = uploaded_image_path(item)
    if path is None or not path.is_file():
        fail(404, "file_not_available", "Для этого снимка доступен только архивный путь")
    return FileResponse(path, media_type=IMAGE_TYPES[path.suffix[1:]], filename=path.name)


@app.delete("/api/v1/images/{image_id}")
def delete_image(image_id: int, s: DemoStore = Depends(store), user: dict = Depends(allow("operator"))):
    """Delete an unreferenced image; never cascade observations or issues."""
    if getattr(s, "postgres", False):
        def delete(connection):
            row = connection.execute("SELECT id,flight_id,file_path FROM agro.image_records WHERE id=%s FOR UPDATE",
                                     (image_id,)).fetchone()
            if row is None:
                fail(404, "not_found", "Снимок не найден")
            if connection.execute("SELECT 1 FROM agro.observations WHERE image_id=%s LIMIT 1",
                                  (image_id,)).fetchone():
                fail(409, "image_has_observations", "Сначала обработайте связанные наблюдения; снимок не удалён")
            connection.execute("DELETE FROM agro.image_records WHERE id=%s", (image_id,))
            return row
        item = pg_mutate(s, user["uid"], delete)
    else:
        with s.lock:
            item = s.images.get(image_id)
            if item is None:
                fail(404, "not_found", "Снимок не найден")
            if any(observation["image_id"] == image_id for observation in s.observations.values()):
                fail(409, "image_has_observations", "Сначала обработайте связанные наблюдения; снимок не удалён")
            del s.images[image_id]
    path = uploaded_image_path(item)
    file_removed = False
    if path is not None:
        try:
            if path.is_file():
                path.unlink()
                file_removed = True
        except OSError:
            logger.exception("Image metadata deleted but upload cleanup failed for image %s", image_id)
    return {"deleted": True, "image_id": image_id, "file_removed": file_removed}


@app.get("/api/v1/observations")
def observations(limit: int = Query(100, ge=1, le=100), offset: int = Query(0, ge=0), field_id: int | None = None,
                 quality: str | None = None, ndvi_min: float | None = Query(None, ge=-1, le=1),
                 ndvi_max: float | None = Query(None, ge=-1, le=1), issue_type: str | None = None,
                 q: str | None = Query(None, max_length=120),
                 s: DemoStore = Depends(store), user: dict = Depends(current_user)):
    if ndvi_min is not None and ndvi_max is not None and ndvi_min > ndvi_max:
        fail(422, "validation_error", "ndvi_min не может быть больше ndvi_max")
    matching_issues = {i["observation_id"] for i in s.issues.values() if i["type"] == issue_type} if issue_type else None
    needle = q.strip().casefold() if q else ""
    items = [o for o in s.observations.values() if (field_id is None or o["field_id"] == field_id)
             and (quality is None or o["quality"] == quality)
             and (ndvi_min is None or o["ndvi"] is not None and o["ndvi"] >= ndvi_min)
             and (ndvi_max is None or o["ndvi"] is not None and o["ndvi"] <= ndvi_max)
             and (matching_issues is None or o["id"] in matching_issues)
             and (not needle or any(needle in str(value).casefold() for value in (
                 o["id"], o["fragment_code"], s.fields[o["field_id"]]["name"],
                 s.fields[o["field_id"]]["code"])))]
    return page(ordering(items), limit, offset)


@app.post("/api/v1/observations", status_code=201)
def create_observation(payload: ObservationCreate, s: DemoStore = Depends(store), user: dict = Depends(allow("operator"))):
    if getattr(s, "postgres", False):
        if payload.image_id not in s.images:
            fail(404,"not_found","Снимок не найден")
        def insert(connection):
            issue_types = sorted(set(payload.issue_types))
            known = {row["code"]:row["id"] for row in connection.execute("SELECT id,code FROM agro.issue_types")}
            if set(issue_types) - set(known):
                fail(422,"validation_error","Неизвестный тип проблемы")
            identifier = connection.execute("""
                INSERT INTO agro.observations(image_id,fragment_code,ndvi,area_ha,quality,control_priority)
                VALUES (%s,%s,%s,%s,%s,%s) RETURNING id
            """, (payload.image_id,payload.fragment_code,payload.ndvi,payload.area_ha,
                  payload.quality,payload.control_priority)).fetchone()["id"]
            for code in issue_types:
                connection.execute("""
                    INSERT INTO agro.observation_issues(observation_id,issue_type_id) VALUES (%s,%s)
                """, (identifier,known[code]))
            return identifier
        return pg_item("observations",pg_mutate(s,user["uid"],insert))
    demo_write_only(s)
    image = s.get("images", payload.image_id)
    if not image:
        fail(404, "not_found", "Снимок не найден")
    if any(o["image_id"] == payload.image_id and o["fragment_code"] == payload.fragment_code for o in s.observations.values()):
        fail(409, "conflict", "Фрагмент уже зарегистрирован")
    parent = s.flights[image["flight_id"]]
    with s.lock:
        item = s.add("observations", payload.model_dump(mode="json") | {"field_id": parent["field_id"], "flight_id": parent["id"], "issue_ids": []})
        for issue_type in sorted(set(payload.issue_types)):
            issue = s.add("issues", {"observation_id": item["id"], "field_id": parent["field_id"], "type": issue_type, "status": "open"})
            item["issue_ids"].append(issue["id"])
        s.observations[item["id"]] = item
    return item


@app.get("/api/v1/observations/{observation_id}")
def observation(observation_id: int, s: DemoStore = Depends(store), user: dict = Depends(current_user)):
    item = s.get("observations", observation_id)
    if not item:
        fail(404, "not_found", "Наблюдение не найдено")
    return item | {"file_path": s.images[item["image_id"]]["file_path"], "flight_code": s.flights[item["flight_id"]]["code"]}


@app.patch("/api/v1/issues/{issue_id}/resolve")
def resolve_issue(issue_id: int, s: DemoStore = Depends(store), user: dict = Depends(allow("agronomist"))):
    if getattr(s, "postgres", False):
        pg_mutate(s,user["uid"],lambda connection: connection.execute(
            "SELECT agro.resolve_issue(%s,%s)",(user["uid"],issue_id)))
        return pg_item("issues",issue_id)
    demo_write_only(s)
    with s.lock:
        issue = s.issues.get(issue_id)
        if not issue:
            fail(404, "not_found", "Проблема не найдена")
        if issue["status"] != "open":
            fail(409, "conflict", "Проблема уже подтверждена как устранённая")
        issue.update(status="resolved", resolved_at=now(), resolved_by=user["sub"])
        return issue.copy()


@app.get("/api/v1/tasks")
def tasks(limit: int = Query(100, ge=1, le=100), offset: int = Query(0, ge=0), field_id: int | None = None,
          status: str | None = None, due_from: date | None = None, due_to: date | None = None,
          sort_by: Literal["id", "due_date", "created_at"] = "id", sort_order: Literal["asc", "desc"] = "asc",
          s: DemoStore = Depends(store), user: dict = Depends(current_user)):
    if due_from and due_to and due_from > due_to:
        fail(422, "validation_error", "due_from не может быть позже due_to")
    items = [t for t in s.tasks.values() if (field_id is None or t["field_id"] == field_id) and (status is None or t["status"] == status)]
    items = [t for t in items if (due_from is None or t["due_date"] >= due_from.isoformat())
             and (due_to is None or t["due_date"] <= due_to.isoformat())]
    items = sorted(items, key=lambda t: (t[sort_by], t["id"]), reverse=sort_order == "desc")
    return page(items, limit, offset)


@app.post("/api/v1/tasks", status_code=201)
def create_task(payload: TaskCreate, s: DemoStore = Depends(store), user: dict = Depends(allow("agronomist"))):
    if getattr(s, "postgres", False):
        field(payload.field_id, s, user)
        if len(payload.issue_ids) != len(set(payload.issue_ids)):
            fail(409,"conflict","Повтор основания")
        for issue_id in payload.issue_ids:
            issue = s.issues.get(issue_id)
            if issue is None:
                fail(404,"not_found","Основание не найдено")
            if issue["field_id"] != payload.field_id or issue["status"] != "open":
                fail(409,"conflict","Основание относится к другому полю или уже устранено")
        identifier = pg_mutate(s,user["uid"],lambda connection: connection.execute("""
            SELECT agro.create_task(%s,%s,%s::bigint[],%s,%s,%s) AS id
        """,(user["uid"],payload.field_id,payload.issue_ids,payload.action,
              payload.priority,payload.due_date)).fetchone()["id"])
        return pg_item("tasks",identifier)
    demo_write_only(s)
    field(payload.field_id, s, user)
    with s.lock:
        if len(payload.issue_ids) != len(set(payload.issue_ids)):
            fail(409, "conflict", "Повтор основания")
        for issue_id in payload.issue_ids:
            issue = s.issues.get(issue_id)
            if issue is None:
                fail(404, "not_found", "Основание не найдено")
            if issue["field_id"] != payload.field_id or issue["status"] != "open":
                fail(409, "conflict", "Основание относится к другому полю или уже устранено")
        item = s.add("tasks", payload.model_dump(mode="json") | {"created_by": user["sub"], "created_at": now(),
                      "status": "assigned", "closed_on": None, "result": None, "assignee_id": None}, "АП")
        s.history[item["id"]] = [{"old_status": None, "new_status": "assigned", "changed_at": item["created_at"], "actor": user["sub"], "reason": None}]
        return item


@app.get("/api/v1/tasks/{task_id}")
def task(task_id: int, s: DemoStore = Depends(store), user: dict = Depends(current_user)):
    return s.get("tasks", task_id) or fail(404, "not_found", "Поручение не найдено")


@app.patch("/api/v1/tasks/{task_id}/status")
def change_status(task_id: int, payload: StatusChange, s: DemoStore = Depends(store), user: dict = Depends(allow("agronomist"))):
    if getattr(s, "postgres", False):
        if task_id not in s.tasks:
            fail(404,"not_found","Поручение не найдено")
        pg_mutate(s,user["uid"],lambda connection: connection.execute(
            "SELECT agro.set_task_status(%s,%s,%s,%s,%s)",
            (user["uid"],task_id,payload.status,payload.result,payload.reason)))
        return pg_item("tasks",task_id)
    demo_write_only(s)
    allowed = {"assigned": {"in_progress", "cancelled"}, "in_progress": {"closed", "cancelled"}}
    with s.lock:
        item = s.tasks.get(task_id)
        if item is None:
            fail(404, "not_found", "Поручение не найдено")
        old = item["status"]
        if payload.status not in allowed.get(old, set()):
            fail(409, "conflict", "Недопустимый переход статуса")
        item["status"] = payload.status
        if payload.status == "closed":
            item["closed_on"] = datetime.now(timezone.utc).date().isoformat()
            item["result"] = payload.result
        s.history[task_id].append({"old_status": old, "new_status": payload.status, "changed_at": now(),
                                   "actor": user["sub"], "reason": payload.reason})
        return item.copy()


@app.get("/api/v1/tasks/{task_id}/history")
def task_history(task_id: int, s: DemoStore = Depends(store), user: dict = Depends(current_user)):
    task(task_id, s, user)
    return s.history[task_id]


@app.get("/api/v1/inspections")
def inspections(limit: int = Query(100, ge=1, le=100), offset: int = Query(0, ge=0), field_id: int | None = None,
                s: DemoStore = Depends(store), user: dict = Depends(current_user)):
    return page(ordering([i for i in s.inspections.values() if field_id is None or i["field_id"] == field_id]), limit, offset)


@app.post("/api/v1/inspections", status_code=201)
def create_inspection(payload: InspectionCreate, s: DemoStore = Depends(store), user: dict = Depends(allow("agronomist"))):
    if getattr(s, "postgres", False):
        field(payload.field_id, s, user)
        if payload.flight_id is not None:
            parent = flight(payload.flight_id, s, user)
            if parent["field_id"] != payload.field_id:
                fail(409,"conflict","Рейс относится к другому полю")
        code = "API-I-" + uuid.uuid4().hex[:16]
        def insert(connection):
            row = connection.execute("""
                INSERT INTO agro.ground_inspections(code,field_id,flight_id,agronomist_id,
                                                    inspected_on,moisture_pct,assessment,recommendation)
                SELECT %s,%s,%s,a.id,%s,%s,%s,%s FROM agro.agronomists a WHERE a.full_name=%s
                RETURNING id
            """, (code,payload.field_id,payload.flight_id,payload.inspected_on,
                  payload.moisture_pct,payload.assessment,payload.recommendation,
                  payload.agronomist_name)).fetchone()
            if row is None:
                fail(404,"not_found","Агроном не найден")
            return row["id"]
        return pg_item("inspections",pg_mutate(s,user["uid"],insert))
    demo_write_only(s)
    field(payload.field_id, s, user)
    if payload.flight_id is not None:
        parent = flight(payload.flight_id, s, user)
        if parent["field_id"] != payload.field_id:
            fail(409, "conflict", "Рейс относится к другому полю")
    return s.add("inspections", payload.model_dump(mode="json"), "АКТ")


@app.get("/api/v1/drones")
def drones(limit: int = Query(100, ge=1, le=100), offset: int = Query(0, ge=0),
           s: DemoStore = Depends(store), user: dict = Depends(current_user)):
    rows = []
    for drone in s.drones.values():
        flights = [f for f in s.flights.values() if f["drone_code"] == drone["code"]]
        minutes = sum((datetime.fromisoformat(f["ended_at"]) - datetime.fromisoformat(f["started_at"])).total_seconds() / 60
                      for f in flights if f["ended_at"])
        rows.append(drone | {"flights_count": len(flights), "flight_minutes": round(minutes, 1),
                             "cancelled_share": sum(f["status"] == "cancelled" for f in flights)/len(flights) if flights else 0})
    return page(ordering(rows), limit, offset)


@app.get("/api/v1/analytics/risks")
def risks(as_of: date = Query(date(2026, 8, 31)), limit: int = Query(100, ge=1, le=100), offset: int = Query(0, ge=0),
          field_id: int | None = None, farm_id: int | None = None, crop_id: int | None = None,
          s: DemoStore = Depends(store), user: dict = Depends(current_user)):
    rows = [field_risk(s, f["id"], as_of) for f in s.fields.values()
            if (field_id is None or f["id"] == field_id) and (farm_id is None or f["farm_id"] == farm_id)
            and (crop_id is None or f["crop_id"] == crop_id)]
    return page(sorted(rows, key=lambda r: (r["score"] is None, -(r["score"] or 0), r["field_id"])), limit, offset)


@app.get("/api/v1/analytics/comparison")
def comparison(as_of: date = Query(date(2026, 8, 31)), limit: int = Query(100, ge=1, le=100),
               offset: int = Query(0, ge=0), field_id: int | None = None,
               field_query: str | None = Query(None, max_length=120),
               match_type: Literal["explicit", "candidate", "unmatched"] | None = None,
               s: DemoStore = Depends(store), user: dict = Depends(current_user)):
    needle = field_query.strip().casefold() if field_query else ""
    rows = [inspection_comparison(s, item, as_of) for item in s.inspections.values()
            if item["inspected_on"] <= as_of.isoformat()
            and (field_id is None or item["field_id"] == field_id)
            and (not needle or any(needle in str(value).casefold() for value in (
                s.fields[item["field_id"]]["name"], s.fields[item["field_id"]]["code"])))]
    if match_type:
        rows = [row for row in rows if row["match_type"] == match_type]
    return page(rows, limit, offset)


@app.get("/api/v1/analytics/before-after")
def before_after(as_of: date = Query(date(2026, 8, 31)), field_id: int | None = None,
                 limit: int = Query(100, ge=1, le=100), offset: int = Query(0, ge=0),
                 s: DemoStore = Depends(store), user: dict = Depends(current_user)):
    rows = [task_before_after(s, task, as_of) for task in s.tasks.values()
            if task.get("closed_on") and task["closed_on"] <= as_of.isoformat()
            and (field_id is None or task["field_id"] == field_id)]
    return page(sorted(rows, key=lambda row: row["task_id"]), limit, offset)


@app.get("/api/v1/recommendations")
def recommendations(as_of: date = Query(date(2026, 8, 31)), limit: int = Query(100, ge=1, le=100), offset: int = Query(0, ge=0),
                    field_filter: int | None = Query(None, alias="field_id"),
                    rule: Literal["review_risk", "stale_flight", "retake", "overdue", "issue_without_task", "water_stress", "leaf_damage"] | None = None,
                    s: DemoStore = Depends(store), user: dict = Depends(current_user)):
    rows = build_recommendations(s, as_of)
    return page([row for row in rows if (field_filter is None or row['field_id'] == field_filter)
                 and (rule is None or row['rule'] == rule)], limit, offset)


@app.get("/api/v1/dashboard")
def dashboard(as_of: date = Query(date(2026, 8, 31)), farm_id: int | None = None, crop_id: int | None = None,
              s: DemoStore = Depends(store), user: dict = Depends(current_user)):
    ids = {f["id"] for f in s.fields.values() if (farm_id is None or f["farm_id"] == farm_id)
           and (crop_id is None or f["crop_id"] == crop_id)}
    flights = [f for f in s.flights.values() if f["field_id"] in ids and f["started_at"][:10] <= as_of.isoformat()]
    tasks = [t for t in s.tasks.values() if t["field_id"] in ids and t["created_at"][:10] <= as_of.isoformat()]
    return {"as_of": as_of, "fields": len(ids), "flights": len(flights),
            "completed_flights": sum(f["status"] == "completed" for f in flights),
            "cancelled_flights": sum(f["status"] == "cancelled" for f in flights),
            "observations": sum(o["field_id"] in ids and s.flights[o["flight_id"]]["started_at"][:10] <= as_of.isoformat()
                                for o in s.observations.values()),
            "open_tasks": sum(task_status_as_of(s, t, as_of) in ("assigned", "in_progress") for t in tasks),
            "risks": risks(as_of, 100, 0, None, farm_id, crop_id, s, user)["items"]}


@app.get("/api/v1/reference-data")
def reference_data(s: DemoStore = Depends(store)):
    """Authenticated lookups for entry forms; no credentials or user records."""
    return {name: ordering(list(getattr(s, name).values()))
            for name in ("fields", "drones", "pilots", "agronomists", "issue_types")}


@app.get("/api/v1/issues")
def issues(limit: int = Query(100, ge=1, le=100), offset: int = Query(0, ge=0),
           field_id: int | None = None, observation_id: int | None = None,
           status: str | None = None, issue_type: str | None = None,
           s: DemoStore = Depends(store)):
    rows = [item for item in s.issues.values()
            if (field_id is None or item["field_id"] == field_id)
            and (observation_id is None or item["observation_id"] == observation_id)
            and (status is None or item["status"] == status)
            and (not issue_type or item["type"] == issue_type)]
    return page(ordering(rows), limit, offset)


@app.get("/api/v1/images")
def images(limit: int = Query(100, ge=1, le=100), offset: int = Query(0, ge=0),
           flight_id: int | None = None, s: DemoStore = Depends(store)):
    return page([image_response(item, sum(o["image_id"] == item["id"] for o in s.observations.values()))
                 for item in ordering([item for item in s.images.values()
                                      if flight_id is None or item["flight_id"] == flight_id])], limit, offset)


@app.get("/api/v1/tasks/{task_id}/issues")
def task_issues(task_id: int, s: DemoStore = Depends(store)):
    item = s.get("tasks", task_id)
    if item is None:
        fail(404, "not_found", "Поручение не найдено")
    rows = ordering([s.issues[identifier] for identifier in item["issue_ids"]])
    return {"items": rows, "total": len(rows), "limit": len(rows), "offset": 0}


from .features import router as features_router
app.include_router(features_router)
