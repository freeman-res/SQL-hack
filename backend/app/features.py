"""PostgreSQL-backed analysis, field map, raster comparison and verification API."""
from __future__ import annotations

import hashlib
import json
from typing import Literal
from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, Query
from fastapi.responses import FileResponse
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field, model_validator
from shapely.geometry import Polygon, shape, mapping
from shapely.geometry.polygon import orient

from .db import get_pool
from .analysis_jobs import run_analysis, run_comparison
from .raster_analysis import VERSION, MIN_OVERLAP, MIN_VALID_PIXELS, CHANGE_THRESHOLD
from .security import allow, current_user
from .schemas import NonBlank

router = APIRouter(prefix="/api/v1")


def _pg():
    from .main import fail
    import os
    if os.getenv("APP_MODE", "demo") != "postgres":
        fail(409, "feature_unavailable", "Функция требует PostgreSQL")


def _fail(status, code, message):
    from .main import fail
    fail(status, code, message)


def _jsonable(row):
    from fastapi.encoders import jsonable_encoder
    return jsonable_encoder(row)


class AnalysisRequest(BaseModel):
    red_band: int = Field(ge=1, le=64)
    nir_band: int = Field(ge=1, le=64)
    threshold: float = Field(default=0.35, ge=-1, le=1, allow_inf_nan=False)

    @model_validator(mode="after")
    def distinct(self):
        if self.red_band == self.nir_band:
            raise ValueError("RED и NIR должны иметь разные номера")
        if round(self.threshold, 3) != self.threshold:
            raise ValueError("Порог NDVI задаётся с точностью до 0.001")
        return self


class BoundaryRequest(BaseModel):
    geometry: dict
    source: NonBlank = Field(max_length=255)


class ZoneConfirmation(BaseModel):
    analysis_id: int = Field(gt=0)
    zone_id: int = Field(gt=0)
    fragment_code: NonBlank = Field(max_length=120)
    issue_types: list[str] = Field(min_length=1)
    control_priority: str = "check"


class ComparisonRequest(BaseModel):
    before_image_id: int = Field(gt=0)
    after_image_id: int = Field(gt=0)


class VerificationRequest(BaseModel):
    outcome: str
    observation_id: int | None = None
    inspection_id: int | None = None
    comparison_id: int | None = None
    note: str | None = Field(default=None,max_length=2000)

    @model_validator(mode="after")
    def valid(self):
        if self.outcome not in ("improved","unchanged","worse","inconclusive"):
            raise ValueError("Неизвестный результат проверки")
        if (self.observation_id is None) == (self.inspection_id is None):
            raise ValueError("Укажите одно наблюдение или один наземный обход")
        return self


def _analysis_row(c, analysis_id):
    row=c.execute("SELECT a.*,u.login AS author FROM agro.image_analysis a LEFT JOIN agro.users u ON u.id=a.requested_by WHERE a.id=%s",(analysis_id,)).fetchone()
    if row is None:
        _fail(404,"not_found","Анализ не найден")
    return row


def _complete_analysis(c,image_id):
    return c.execute("""SELECT * FROM agro.image_analysis WHERE image_id=%s AND status='completed'
                        ORDER BY finished_at DESC,id DESC LIMIT 1""",(image_id,)).fetchone()


@router.post("/images/{image_id}/analysis")
def request_analysis(image_id:int,payload:AnalysisRequest,background:BackgroundTasks,
                     user:dict=Depends(allow("operator"))):
    _pg()
    from .main import uploaded_image_path
    params=json.dumps(payload.model_dump(),sort_keys=True,separators=(",",":"))
    digest=hashlib.sha256(params.encode()).hexdigest()
    with get_pool().connection() as c:
        image=c.execute("""SELECT i.*,f.field_id FROM agro.image_records i
                          JOIN agro.flights f ON f.id=i.flight_id WHERE i.id=%s""",(image_id,)).fetchone()
        if image is None:
            _fail(404,"not_found","Снимок не найден")
        if user["role"] != "admin" and image["uploaded_by"] != user["uid"]:
            _fail(403,"forbidden","Анализировать может оператор, загрузивший снимок")
        if not image["sha256"]:
            return {"status":"unsupported","reason":"managed_upload_missing","image_id":image_id}
        existing=c.execute("""SELECT id,status,error_code FROM agro.image_analysis
            WHERE image_id=%s AND sha256=%s AND algorithm_version=%s AND parameters_hash=%s FOR UPDATE""",
            (image_id,image["sha256"],VERSION,digest)).fetchone()
        if existing:
            if existing["status"]=="failed":
                c.execute("SELECT set_config('agro.actor_id',%s,true)",(str(user["uid"]),))
                existing=c.execute("""UPDATE agro.image_analysis SET status='queued',error_code=NULL,
                    started_at=NULL,finished_at=NULL,preview_path=NULL
                    WHERE id=%s AND status='failed' RETURNING id,status,error_code""",(existing["id"],)).fetchone()
            if existing["status"]=="queued":
                background.add_task(run_analysis,existing["id"])
            return _jsonable(existing|{"image_id":image_id})
        unsupported=image["content_type"]!="image/tiff" or uploaded_image_path(image) is None
        c.execute("SELECT set_config('agro.actor_id',%s,true)",(str(user["uid"]),))
        row=c.execute("""INSERT INTO agro.image_analysis
            (image_id,field_id,sha256,algorithm_version,parameters_hash,red_band,nir_band,threshold,status,error_code,finished_at,requested_by)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
            ON CONFLICT(image_id,sha256,algorithm_version,parameters_hash) DO NOTHING
            RETURNING id,status,error_code""",
            (image_id,image["field_id"],image["sha256"],VERSION,digest,payload.red_band,payload.nir_band,
             payload.threshold,"unsupported" if unsupported else "queued",
             "red_nir_geotiff_required" if unsupported else None,
             datetime.now(timezone.utc) if unsupported else None,user["uid"])).fetchone()
        if row is None:
            row=c.execute("""SELECT id,status,error_code FROM agro.image_analysis
                WHERE image_id=%s AND sha256=%s AND algorithm_version=%s AND parameters_hash=%s""",
                (image_id,image["sha256"],VERSION,digest)).fetchone()
    if not unsupported:
        background.add_task(run_analysis,row["id"])
    return _jsonable(row|{"image_id":image_id})


@router.get("/images/{image_id}/analysis")
def list_analysis(image_id:int,limit:int=Query(20,ge=1,le=100),offset:int=Query(0,ge=0),
                  user:dict=Depends(current_user)):
    _pg()
    with get_pool().connection() as c:
        if not c.execute("SELECT 1 FROM agro.image_records WHERE id=%s",(image_id,)).fetchone():
            _fail(404,"not_found","Снимок не найден")
        total=c.execute("SELECT count(*) AS n FROM agro.image_analysis WHERE image_id=%s",(image_id,)).fetchone()["n"]
        rows=c.execute("SELECT a.*,u.login AS author FROM agro.image_analysis a LEFT JOIN agro.users u ON u.id=a.requested_by WHERE image_id=%s ORDER BY a.id DESC LIMIT %s OFFSET %s",
                       (image_id,limit,offset)).fetchall()
        for row in rows:
            row["zones"]=[dict(z) for z in c.execute("""SELECT id,zone_code,geometry,area_ha,mean_ndvi,pixel_count,
                source,created_at,created_by
                FROM agro.analysis_zones WHERE analysis_id=%s ORDER BY id LIMIT 129""",(row["id"],))]
            row["preview_url"] = f'/api/v1/images/{image_id}/analysis/{row["id"]}/preview' if row["status"]=="completed" else None
    return _jsonable({"items":rows,"total":total,"limit":limit,"offset":offset})


@router.get("/images/{image_id}/analysis/{analysis_id}")
def analysis_detail(image_id:int,analysis_id:int,user:dict=Depends(current_user)):
    _pg()
    with get_pool().connection() as c:
        row=_analysis_row(c,analysis_id)
        if row["image_id"]!=image_id:
            _fail(404,"not_found","Анализ снимка не найден")
        row["zones"]=[dict(z) for z in c.execute("""SELECT id,zone_code,geometry,area_ha,mean_ndvi,pixel_count,
            source,created_at,created_by FROM agro.analysis_zones WHERE analysis_id=%s ORDER BY id LIMIT 129""",
            (analysis_id,))]
        row["preview_url"]=f'/api/v1/images/{image_id}/analysis/{analysis_id}/preview' if row["status"]=="completed" else None
    return _jsonable(row)


@router.get("/images/{image_id}/analysis/{analysis_id}/preview")
def analysis_preview(image_id:int,analysis_id:int,user:dict=Depends(current_user)):
    _pg()
    from .main import upload_root
    with get_pool().connection() as c:
        row=_analysis_row(c,analysis_id)
    if row["image_id"]!=image_id or row["status"]!="completed" or row["preview_path"]!=f"analysis/{analysis_id}.png":
        _fail(404,"not_found","Предпросмотр недоступен")
    path=upload_root()/"analysis"/f"{analysis_id}.png"
    if not path.is_file():
        _fail(404,"not_found","Предпросмотр недоступен")
    return FileResponse(path,media_type="image/png")


@router.post("/observations/from-analysis",status_code=201)
def confirm_zone(payload:ZoneConfirmation,user:dict=Depends(allow("operator"))):
    _pg()
    if payload.control_priority not in ("none","check","urgent","resurvey"):
        _fail(422,"validation_error","Неизвестный приоритет контроля")
    with get_pool().connection() as c:
        row=c.execute("""SELECT a.*,z.id AS zone_id,z.mean_ndvi,z.area_ha,i.uploaded_by
            FROM agro.image_analysis a JOIN agro.analysis_zones z ON z.analysis_id=a.id
            JOIN agro.image_records i ON i.id=a.image_id WHERE a.id=%s AND z.id=%s FOR UPDATE OF z""",
            (payload.analysis_id,payload.zone_id)).fetchone()
        if not row:
            _fail(404,"not_found","Зона не найдена")
        if row["status"]!="completed":
            _fail(409,"conflict","Анализ не завершён")
        if user["role"]!="admin" and row["uploaded_by"]!=user["uid"]:
            _fail(403,"forbidden","Зона принадлежит другому оператору")
        known={r["code"]:r["id"] for r in c.execute("SELECT id,code FROM agro.issue_types")}
        if set(payload.issue_types)-set(known):
            _fail(422,"validation_error","Неизвестный тип проблемы")
        if c.execute("SELECT 1 FROM agro.observations WHERE zone_id=%s",(payload.zone_id,)).fetchone():
            _fail(409,"conflict","Зона уже подтверждена")
        c.execute("SELECT set_config('agro.actor_id',%s,true)",(str(user["uid"]),))
        item=c.execute("""INSERT INTO agro.observations
            (image_id,analysis_id,zone_id,fragment_code,ndvi,area_ha,quality,control_priority,confirmed_by)
            VALUES (%s,%s,%s,%s,%s,%s,'usable',%s,%s) RETURNING id""",
            (row["image_id"],payload.analysis_id,payload.zone_id,payload.fragment_code,
             row["mean_ndvi"],row["area_ha"],payload.control_priority,user["uid"])).fetchone()
        for code in sorted(set(payload.issue_types)):
            c.execute("INSERT INTO agro.observation_issues(observation_id,issue_type_id) VALUES (%s,%s)",
                      (item["id"],known[code]))
    return {"id":item["id"],"analysis_id":payload.analysis_id,"zone_id":payload.zone_id,"image_id":row["image_id"]}


def _boundary(geo):
    if not isinstance(geo,dict):
        _fail(422,"validation_error","Нужен GeoJSON Polygon")
    if "crs" in geo:
        _fail(422,"validation_error","Граница должна быть GeoJSON WGS 84 без отдельного CRS")
    if geo.get("type")!="Polygon" or not isinstance(geo.get("coordinates"),list):
        _fail(422,"validation_error","Нужен GeoJSON Polygon")
    rings=geo["coordinates"]
    if not 1<=len(rings)<=32:
        _fail(422,"validation_error","Некорректная сложность контура")
    for ring in rings:
        if not isinstance(ring,list) or not 4<=len(ring)<=5000:
            _fail(422,"validation_error","Кольцо должно содержать от 4 до 5000 точек")
        for pt in ring:
            # Bounds also reject NaN/infinity; exact types exclude bool coordinates.
            if (not isinstance(pt,list) or len(pt)!=2 or
                not all(type(v) in (int,float) for v in pt) or
                not (-180<=pt[0]<=180 and -90<=pt[1]<=90)):
                _fail(422,"validation_error","Недопустимые координаты WGS 84")
        if ring[0]!=ring[-1]:
            _fail(422,"validation_error","Контур должен быть замкнут")
    geom=shape(geo)
    if not isinstance(geom,Polygon) or not geom.is_valid or geom.is_empty or geom.area==0:
        _fail(422,"validation_error","Контур пересекает себя или не имеет площади")
    return mapping(orient(geom,sign=1.0))


@router.put("/fields/{field_id}/boundary")
def update_boundary(field_id:int,payload:BoundaryRequest,user:dict=Depends(allow("agronomist"))):
    _pg()
    geom=_boundary(payload.geometry)
    with get_pool().connection() as c:
        if not c.execute("SELECT 1 FROM agro.fields WHERE id=%s",(field_id,)).fetchone():
            _fail(404,"not_found","Поле не найдено")
        c.execute("SELECT set_config('agro.actor_id',%s,true)",(str(user["uid"]),))
        row=c.execute("""INSERT INTO agro.field_boundaries(field_id,geometry,source,confirmed_by)
            VALUES (%s,%s,%s,%s) ON CONFLICT(field_id) DO UPDATE SET geometry=excluded.geometry,
            source=excluded.source,confirmed_by=excluded.confirmed_by,updated_at=clock_timestamp() RETURNING *""",
            (field_id,Jsonb(geom),payload.source.strip(),user["uid"])).fetchone()
    return _jsonable(row)


@router.get("/fields/{field_id}/map")
def field_map(field_id:int,limit:int=Query(100,ge=1,le=100),offset:int=Query(0,ge=0),
              user:dict=Depends(current_user)):
    _pg()
    with get_pool().connection() as c:
        if not c.execute("SELECT 1 FROM agro.fields WHERE id=%s",(field_id,)).fetchone():
            _fail(404,"not_found","Поле не найдено")
        boundary=c.execute("SELECT * FROM agro.field_boundaries WHERE field_id=%s",(field_id,)).fetchone()
        rows=c.execute("""SELECT 'image' AS kind,i.id,%s::bigint AS field_id,p.geometry,i.captured_at AS date,
                   i.flight_id,NULL::bigint AS observation_id,i.id AS image_id,
                   CASE WHEN p.geometry IS NULL THEN 'coordinates_unavailable' END AS reason,
                   p.source AS geometry_source,p.updated_at AS geometry_updated_at,p.created_by AS geometry_author_id
                   FROM agro.image_records i JOIN agro.flights f ON f.id=i.flight_id
                   LEFT JOIN agro.image_footprints p ON p.image_id=i.id WHERE f.field_id=%s
                   UNION ALL
                   SELECT 'observation',o.id,%s,z.geometry,i.captured_at,i.flight_id,o.id,o.image_id,
                   CASE WHEN z.geometry IS NULL THEN 'coordinates_unavailable' END,
                   z.source,z.created_at,z.created_by
                   FROM agro.observations o JOIN agro.image_records i ON i.id=o.image_id
                   JOIN agro.flights f ON f.id=i.flight_id
                   LEFT JOIN agro.analysis_zones z ON z.id=o.zone_id WHERE f.field_id=%s
                   ORDER BY kind,id LIMIT %s OFFSET %s""",
                   (field_id,field_id,field_id,field_id,limit,offset)).fetchall()
        total=c.execute("""SELECT (SELECT count(*) FROM agro.image_records i JOIN agro.flights f ON f.id=i.flight_id WHERE f.field_id=%s)
                   +(SELECT count(*) FROM agro.observations o JOIN agro.image_records i ON i.id=o.image_id
                     JOIN agro.flights f ON f.id=i.flight_id WHERE f.field_id=%s) AS n""",(field_id,field_id)).fetchone()["n"]
    return _jsonable({"field_id":field_id,"boundary":boundary,"items":rows,"total":total,"limit":limit,"offset":offset})


@router.get("/fields/{field_id}/image-pairs")
def image_pairs(field_id:int,limit:int=Query(50,ge=1,le=100),offset:int=Query(0,ge=0),
                user:dict=Depends(current_user)):
    _pg()
    with get_pool().connection() as c:
        if not c.execute("SELECT 1 FROM agro.fields WHERE id=%s",(field_id,)).fetchone():
            _fail(404,"not_found","Поле не найдено")
        rows=c.execute("""WITH latest AS (
            SELECT DISTINCT ON (image_id) * FROM agro.image_analysis
            WHERE status='completed' ORDER BY image_id,finished_at DESC,id DESC
        ) SELECT b.image_id AS before_image_id,a.image_id AS after_image_id,
            b.id AS before_analysis_id,a.id AS after_analysis_id,
            bi.captured_at AS before_at,ai.captured_at AS after_at,
            CASE WHEN bp.geometry IS NULL OR ap.geometry IS NULL THEN 'geometry_missing'
                 WHEN b.red_band<>a.red_band OR b.nir_band<>a.nir_band OR
                      (b.metrics->'calibration')-0<>(a.metrics->'calibration')-0
                      THEN 'different_bands_or_calibration'
                 ELSE NULL END AS reason
            FROM latest b JOIN latest a ON b.field_id=a.field_id AND b.id<>a.id
            JOIN agro.image_records bi ON bi.id=b.image_id JOIN agro.image_records ai ON ai.id=a.image_id
            JOIN agro.flights bf ON bf.id=bi.flight_id JOIN agro.flights af ON af.id=ai.flight_id
            LEFT JOIN agro.image_footprints bp ON bp.image_id=b.image_id
            LEFT JOIN agro.image_footprints ap ON ap.image_id=a.image_id
            WHERE b.field_id=%s AND b.status='completed' AND a.status='completed'
              AND bf.status='completed' AND af.status='completed' AND bi.captured_at<ai.captured_at
              AND bi.captured_at::date<>ai.captured_at::date
            ORDER BY bi.captured_at DESC,ai.captured_at DESC,bi.id,ai.id LIMIT %s OFFSET %s""",(field_id,limit,offset)).fetchall()
        total=c.execute("""WITH latest AS (
            SELECT DISTINCT ON (image_id) * FROM agro.image_analysis
            WHERE status='completed' ORDER BY image_id,finished_at DESC,id DESC
        ) SELECT count(*) AS n FROM latest b JOIN latest a
            ON b.field_id=a.field_id AND b.id<>a.id
            JOIN agro.image_records bi ON bi.id=b.image_id JOIN agro.image_records ai ON ai.id=a.image_id
            JOIN agro.flights bf ON bf.id=bi.flight_id JOIN agro.flights af ON af.id=ai.flight_id
            WHERE b.field_id=%s AND b.status='completed' AND a.status='completed'
              AND bf.status='completed' AND af.status='completed' AND bi.captured_at<ai.captured_at
              AND bi.captured_at::date<>ai.captured_at::date""",(field_id,)).fetchone()["n"]
    ids=list({i for row in rows for i in (row["before_image_id"],row["after_image_id"])})
    if ids:
        with get_pool().connection() as c:
            footprints=c.execute("""SELECT image_id,geometry FROM agro.image_footprints
                WHERE image_id=ANY(%s::bigint[])""",(ids,)).fetchall()
        geom={r["image_id"]:shape(r["geometry"]) for r in footprints}
        for row in rows:
            before,after=row["before_image_id"],row["after_image_id"]
            if row["reason"] is None and before in geom and after in geom and not geom[before].intersects(geom[after]):
                row["reason"]="no_overlap"
    return _jsonable({"items":rows,"total":total,"limit":limit,"offset":offset})


@router.post("/fields/{field_id}/changes")
def request_changes(field_id:int,payload:ComparisonRequest,background:BackgroundTasks,
                    user:dict=Depends(allow("agronomist"))):
    _pg()
    if payload.before_image_id==payload.after_image_id:
        _fail(422,"validation_error","Нужны два разных снимка")
    params=json.dumps({"min_overlap":MIN_OVERLAP,"min_valid_pixels":MIN_VALID_PIXELS,
                       "change_threshold":CHANGE_THRESHOLD},sort_keys=True)
    digest=hashlib.sha256(params.encode()).hexdigest()
    with get_pool().connection() as c:
        if not c.execute("SELECT 1 FROM agro.fields WHERE id=%s",(field_id,)).fetchone():
            _fail(404,"not_found","Поле не найдено")
        before=_complete_analysis(c,payload.before_image_id)
        after=_complete_analysis(c,payload.after_image_id)
        if before is None or after is None:
            return {"status":"not_comparable","reason":"analysis_not_completed"}
        pair=c.execute("""SELECT bi.captured_at AS before_at,ai.captured_at AS after_at,
                           bf.status AS before_status,af.status AS after_status
            FROM agro.image_records bi JOIN agro.image_records ai ON ai.id=%s
            JOIN agro.flights bf ON bf.id=bi.flight_id JOIN agro.flights af ON af.id=ai.flight_id
            WHERE bi.id=%s AND bf.field_id=%s AND af.field_id=%s""",
            (payload.after_image_id,payload.before_image_id,field_id,field_id)).fetchone()
        if not pair:
            _fail(409,"conflict","Снимки относятся к другому полю")
        if before["field_id"]!=field_id or after["field_id"]!=field_id or pair["before_status"]!="completed" or pair["after_status"]!="completed" or pair["before_at"].date()>=pair["after_at"].date():
            return {"status":"not_comparable","reason":"flight_or_dates_incompatible"}
        existing=c.execute("""SELECT id,status,reason FROM agro.image_comparisons WHERE before_analysis_id=%s
            AND after_analysis_id=%s AND algorithm_version=%s AND parameters_hash=%s FOR UPDATE""",
            (before["id"],after["id"],VERSION,digest)).fetchone()
        if existing:
            if existing["status"]=="failed":
                c.execute("SELECT set_config('agro.actor_id',%s,true)",(str(user["uid"]),))
                existing=c.execute("""UPDATE agro.image_comparisons SET status='queued',reason=NULL,
                    finished_at=NULL WHERE id=%s AND status='failed' RETURNING id,status,reason""",
                    (existing["id"],)).fetchone()
            if existing["status"]=="queued": background.add_task(run_comparison,existing["id"])
            return _jsonable(existing)
        c.execute("SELECT set_config('agro.actor_id',%s,true)",(str(user["uid"]),))
        row=c.execute("""INSERT INTO agro.image_comparisons
            (field_id,before_analysis_id,after_analysis_id,algorithm_version,parameters_hash,requested_by)
            VALUES (%s,%s,%s,%s,%s,%s) RETURNING id,status""",
            (field_id,before["id"],after["id"],VERSION,digest,user["uid"])).fetchone()
    background.add_task(run_comparison,row["id"])
    return row


COMPARISON_SELECT = """SELECT cmp.*,u.login AS author,
    jsonb_build_object('image_id',b.image_id,'analysis_id',b.id,'red_band',b.red_band,
      'nir_band',b.nir_band,'threshold',b.threshold) AS before_parameters,
    jsonb_build_object('image_id',a.image_id,'analysis_id',a.id,'red_band',a.red_band,
      'nir_band',a.nir_band,'threshold',a.threshold) AS after_parameters
    FROM agro.image_comparisons cmp
    JOIN agro.image_analysis b ON b.id=cmp.before_analysis_id
    JOIN agro.image_analysis a ON a.id=cmp.after_analysis_id
    LEFT JOIN agro.users u ON u.id=cmp.requested_by """


@router.get("/fields/{field_id}/changes")
def comparison_history(field_id:int,limit:int=Query(20,ge=1,le=100),offset:int=Query(0,ge=0),
                       user:dict=Depends(current_user)):
    _pg()
    with get_pool().connection() as c:
        if not c.execute("SELECT 1 FROM agro.fields WHERE id=%s",(field_id,)).fetchone():
            _fail(404,"not_found","Поле не найдено")
        total=c.execute("SELECT count(*) AS n FROM agro.image_comparisons WHERE field_id=%s",(field_id,)).fetchone()["n"]
        rows=c.execute(COMPARISON_SELECT+" WHERE cmp.field_id=%s ORDER BY cmp.id DESC LIMIT %s OFFSET %s",
                       (field_id,limit,offset)).fetchall()
    return _jsonable({"items":rows,"total":total,"limit":limit,"offset":offset})


@router.get("/fields/{field_id}/changes/{comparison_id}")
def changes(field_id:int,comparison_id:int,user:dict=Depends(current_user)):
    _pg()
    with get_pool().connection() as c:
        row=c.execute(COMPARISON_SELECT+" WHERE cmp.id=%s AND cmp.field_id=%s",(comparison_id,field_id)).fetchone()
    if row is None: _fail(404,"not_found","Сравнение не найдено")
    return _jsonable(row)


@router.get("/issues/{issue_id}/task-suggestion")
def task_suggestion(issue_id:int,user:dict=Depends(allow("agronomist"))):
    _pg()
    from .pg_store import PostgresStore
    from .recommendations import build_recommendations
    s=PostgresStore()
    issue=s.issues.get(issue_id)
    if issue is None: _fail(404,"not_found","Проблема не найдена")
    if issue["status"]!="open": _fail(409,"conflict","Проблема уже закрыта")
    active=next((t["id"] for t in s.tasks.values() if issue_id in t["issue_ids"]
                 and t["status"] in ("assigned","in_progress")),None)
    rules=[r for r in build_recommendations(s,datetime.now(timezone.utc).date())
           if issue_id in r["evidence_ids"] and r["rule"] in ("water_stress","leaf_damage","issue_without_task")]
    preferred=next((r for r in rules if r["rule"]!="issue_without_task"),rules[0] if rules else None)
    return {"issue_id":issue_id,"field_id":issue["field_id"],"active_task_id":active,
            "suggestion":None if active else {"rule":preferred["rule"] if preferred else "review_issue",
                "reason":preferred["reason"] if preferred else "Открытая проблема требует проверки агрономом",
                "action":preferred["action"] if preferred else "Проверить участок и определить мероприятие",
                "priority":"high" if issue["type"]=="water_stress" else "normal",
                "evidence_ids":[issue_id],"requires_confirmation":True}}


# Keep candidate dates aligned with check_verification() in migration 008.
EVIDENCE_SELECT = """WITH task AS (
    SELECT * FROM agro.action_tasks WHERE id=%s AND status='closed'
), evidence AS (
    SELECT o.id,'observation'::text AS kind,i.captured_at AS evidence_at,
           o.fragment_code AS label,o.image_id
    FROM task t JOIN agro.flights f ON f.field_id=t.field_id
    JOIN agro.image_records i ON i.flight_id=f.id JOIN agro.observations o ON o.image_id=i.id
    WHERE (t.closed_at IS NOT NULL AND i.captured_at>t.closed_at)
       OR (t.closed_at IS NULL AND (i.captured_at AT TIME ZONE 'UTC')::date>t.closed_on)
    UNION ALL
    SELECT g.id,'inspection',g.inspected_on::timestamp AT TIME ZONE 'UTC',
           'Наземный обход',NULL::bigint
    FROM task t JOIN agro.ground_inspections g ON g.field_id=t.field_id
    WHERE g.inspected_on>COALESCE((t.closed_at AT TIME ZONE 'UTC')::date,t.closed_on)
) """


def _closed_task(c,task_id):
    row=c.execute("SELECT field_id,status FROM agro.action_tasks WHERE id=%s",(task_id,)).fetchone()
    if row is None: _fail(404,"not_found","Поручение не найдено")
    if row["status"]!="closed": _fail(409,"conflict","Сначала завершите поручение")
    return row


@router.get("/tasks/{task_id}/verification-sources")
def verification_sources(task_id:int,kind:Literal["observation","inspection"],
                         limit:int=Query(20,ge=1,le=100),offset:int=Query(0,ge=0),
                         user:dict=Depends(allow("agronomist"))):
    _pg()
    with get_pool().connection() as c:
        _closed_task(c,task_id)
        total=c.execute(EVIDENCE_SELECT+"SELECT count(*) AS n FROM evidence WHERE kind=%s",(task_id,kind)).fetchone()["n"]
        rows=c.execute(EVIDENCE_SELECT+"SELECT * FROM evidence WHERE kind=%s ORDER BY evidence_at DESC,id DESC LIMIT %s OFFSET %s",
                       (task_id,kind,limit,offset)).fetchall()
    return _jsonable({"items":rows,"total":total,"limit":limit,"offset":offset})


@router.get("/tasks/{task_id}/verification-comparisons")
def verification_comparisons(task_id:int,kind:Literal["observation","inspection"],source_id:int=Query(gt=0),
                            limit:int=Query(20,ge=1,le=100),offset:int=Query(0,ge=0),
                            user:dict=Depends(allow("agronomist"))):
    _pg()
    with get_pool().connection() as c:
        task=_closed_task(c,task_id)
        proof=c.execute(EVIDENCE_SELECT+"SELECT * FROM evidence WHERE kind=%s AND id=%s",
                        (task_id,kind,source_id)).fetchone()
        if proof is None: _fail(422,"validation_error","Источник не подходит для проверки этого поручения")
        where=""" WHERE cmp.field_id=%s AND cmp.status='completed' AND
            ((%s='observation' AND a.image_id=%s) OR
             (%s='inspection' AND (SELECT (captured_at AT TIME ZONE 'UTC')::date
                FROM agro.image_records WHERE id=a.image_id)<=%s::date)) """
        args=(task["field_id"],kind,proof["image_id"],kind,proof["evidence_at"].astimezone(timezone.utc).date())
        total=c.execute("SELECT count(*) AS n FROM ("+COMPARISON_SELECT+where+") candidates",args).fetchone()["n"]
        rows=c.execute(COMPARISON_SELECT+where+" ORDER BY cmp.id DESC LIMIT %s OFFSET %s",(*args,limit,offset)).fetchall()
    return _jsonable({"items":rows,"total":total,"limit":limit,"offset":offset})


@router.post("/tasks/{task_id}/verifications",status_code=201)
def add_verification(task_id:int,payload:VerificationRequest,user:dict=Depends(allow("agronomist"))):
    _pg()
    with get_pool().connection() as c:
        if not c.execute("SELECT 1 FROM agro.action_tasks WHERE id=%s",(task_id,)).fetchone():
            _fail(404,"not_found","Поручение не найдено")
        c.execute("SELECT set_config('agro.actor_id',%s,true)",(str(user["uid"]),))
        row=c.execute("""INSERT INTO agro.task_verifications
            (task_id,observation_id,inspection_id,comparison_id,outcome,author_id,evidence_at,note)
            VALUES (%s,%s,%s,%s,%s,%s,clock_timestamp(),%s) RETURNING *""",
            (task_id,payload.observation_id,payload.inspection_id,payload.comparison_id,payload.outcome,
             user["uid"],payload.note)).fetchone()
    return _jsonable(row)


@router.get("/tasks/{task_id}/verifications")
def verifications(task_id:int,limit:int=Query(50,ge=1,le=100),offset:int=Query(0,ge=0),
                  user:dict=Depends(current_user)):
    _pg()
    with get_pool().connection() as c:
        if not c.execute("SELECT 1 FROM agro.action_tasks WHERE id=%s",(task_id,)).fetchone():
            _fail(404,"not_found","Поручение не найдено")
        total=c.execute("SELECT count(*) AS n FROM agro.task_verifications WHERE task_id=%s",(task_id,)).fetchone()["n"]
        rows=c.execute("""SELECT v.*,u.login AS author FROM agro.task_verifications v
            JOIN agro.users u ON u.id=v.author_id WHERE task_id=%s
            ORDER BY v.id DESC LIMIT %s OFFSET %s""",(task_id,limit,offset)).fetchall()
    return _jsonable({"items":rows,"total":total,"limit":limit,"offset":offset})
