"""Durable PostgreSQL queue workers; a restart reclaims unfinished calculations."""
from __future__ import annotations

import hashlib
import logging
from pathlib import Path
from threading import Thread, Semaphore

from psycopg.types.json import Jsonb

from .db import get_pool
from .raster_analysis import (VERSION, NotComparable, UnsupportedRaster, analyze,
                              compare, footprint, open_raster)

log = logging.getLogger(__name__)
_job_slot = Semaphore(1)


def _file(row):
    from .main import uploaded_image_path
    path = uploaded_image_path(row)
    if path is None or not path.is_file():
        raise UnsupportedRaster("managed_upload_missing")
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        while chunk := stream.read(1024 * 1024):
            digest.update(chunk)
    if digest.hexdigest() != row["sha256"]:
        raise UnsupportedRaster("sha256_mismatch")
    return path


def _preview(low, analysis_id: int):
    from PIL import Image
    from .main import upload_root
    import numpy as np
    output = upload_root() / "analysis" / f"{analysis_id}.png"
    output.parent.mkdir(parents=True, exist_ok=True)
    canvas = np.zeros((*low.shape, 4), dtype="uint8")
    canvas[low] = (230, 42, 42, 130)
    picture = Image.fromarray(canvas, "RGBA")
    picture.thumbnail((1024, 1024), Image.Resampling.NEAREST)
    tmp = output.with_suffix(".tmp")
    picture.save(tmp, format="PNG")
    tmp.replace(output)
    return f"analysis/{analysis_id}.png"


def run_analysis(analysis_id: int):
    with _job_slot:
        return _run_analysis(analysis_id)


def _run_analysis(analysis_id: int):
    with get_pool().connection() as c:
        row = c.execute("""
            UPDATE agro.image_analysis SET status='processing',started_at=clock_timestamp()
            WHERE id=%s AND status='queued' RETURNING *
        """, (analysis_id,)).fetchone()
    if not row:
        return
    try:
        with get_pool().connection() as c:
            image = c.execute("SELECT * FROM agro.image_records WHERE id=%s", (row["image_id"],)).fetchone()
        if image is None:
            raise UnsupportedRaster("image_missing")
        data = open_raster(_file(image), row["red_band"], row["nir_band"])
        metrics, zones, low = analyze(data, float(row["threshold"]))
        relative = _preview(low, analysis_id)
        with get_pool().connection() as c:
            if row["requested_by"] is not None:
                c.execute("SELECT set_config('agro.actor_id',%s,true)", (str(row["requested_by"]),))
            c.execute("""
                INSERT INTO agro.image_footprints(image_id,field_id,geometry,source,created_by)
                VALUES (%s,%s,%s,'geotiff_transform',%s) ON CONFLICT(image_id) DO UPDATE
                SET geometry=excluded.geometry,source=excluded.source,
                    created_by=COALESCE(agro.image_footprints.created_by,excluded.created_by),
                    updated_at=clock_timestamp()
            """, (row["image_id"],row["field_id"],Jsonb(footprint(data)),row["requested_by"]))
            c.execute("DELETE FROM agro.analysis_zones WHERE analysis_id=%s", (analysis_id,))
            for zone in zones:
                c.execute("""
                    INSERT INTO agro.analysis_zones(analysis_id,field_id,zone_code,geometry,area_ha,mean_ndvi,pixel_count,source,created_by)
                    VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)
                """, (analysis_id,row["field_id"],zone["zone_code"],Jsonb(zone["geometry"]),
                      zone["area_ha"],zone["mean_ndvi"],zone["pixel_count"],row["algorithm_version"],row["requested_by"]))
            c.execute("""
                UPDATE agro.image_analysis SET status='completed',metrics=%s,preview_path=%s,
                    finished_at=clock_timestamp(),error_code=NULL WHERE id=%s
            """, (Jsonb(metrics),relative,analysis_id))
    except Exception as exc:
        if not isinstance(exc, UnsupportedRaster):
            log.exception("Analysis %s failed", analysis_id)
        with get_pool().connection() as c:
            c.execute("""UPDATE agro.image_analysis SET status=%s,error_code=%s,
                        finished_at=clock_timestamp() WHERE id=%s""",
                      ("unsupported" if isinstance(exc, UnsupportedRaster) else "failed",
                       str(exc) if isinstance(exc, UnsupportedRaster) else "processing_error",analysis_id))


def run_comparison(comparison_id: int):
    with _job_slot:
        return _run_comparison(comparison_id)


def _run_comparison(comparison_id: int):
    with get_pool().connection() as c:
        row = c.execute("""UPDATE agro.image_comparisons SET status='processing'
                           WHERE id=%s AND status='queued' RETURNING *""",(comparison_id,)).fetchone()
    if not row:
        return
    try:
        with get_pool().connection() as c:
            pair = c.execute("""
                SELECT a.*,i.flight_id,i.file_path,i.content_type,i.sha256,i.size_bytes
                FROM agro.image_analysis a JOIN agro.image_records i ON i.id=a.image_id
                WHERE a.id IN (%s,%s)
            """,(row["before_analysis_id"],row["after_analysis_id"])).fetchall()
        by_id = {p["id"]: p for p in pair}
        before, after = by_id[row["before_analysis_id"]], by_id[row["after_analysis_id"]]
        if before["status"] != "completed" or after["status"] != "completed":
            raise NotComparable("analysis_not_completed")
        b = open_raster(_file(before),before["red_band"],before["nir_band"])
        a = open_raster(_file(after),after["red_band"],after["nir_band"])
        metrics = compare(b,a)
        with get_pool().connection() as c:
            c.execute("""UPDATE agro.image_comparisons SET status='completed',metrics=%s,
                        reason=NULL,finished_at=clock_timestamp() WHERE id=%s""",
                      (Jsonb(metrics),comparison_id))
    except Exception as exc:
        if not isinstance(exc, (NotComparable, UnsupportedRaster)):
            log.exception("Comparison %s failed", comparison_id)
        with get_pool().connection() as c:
            c.execute("""UPDATE agro.image_comparisons SET status=%s,reason=%s,
                        finished_at=clock_timestamp() WHERE id=%s""",
                      ("not_comparable" if isinstance(exc,(NotComparable,UnsupportedRaster)) else "failed",
                       str(exc) if isinstance(exc,(NotComparable,UnsupportedRaster)) else "processing_error",comparison_id))


def recover_jobs():
    with get_pool().connection() as c:
        c.execute("UPDATE agro.image_analysis SET status='queued' WHERE status='processing'")
        c.execute("UPDATE agro.image_comparisons SET status='queued' WHERE status='processing'")
        analyses = [r["id"] for r in c.execute("SELECT id FROM agro.image_analysis WHERE status='queued' ORDER BY id")]
        comparisons = [r["id"] for r in c.execute("SELECT id FROM agro.image_comparisons WHERE status='queued' ORDER BY id")]
    for identifier in analyses:
        run_analysis(identifier)
    for identifier in comparisons:
        run_comparison(identifier)


def start_recovery():
    Thread(target=recover_jobs, name="agro-analysis-recovery", daemon=True).start()
