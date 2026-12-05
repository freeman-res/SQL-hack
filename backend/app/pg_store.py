"""PostgreSQL projection and atomic writes; one repeatable-read snapshot per request."""
import os
from contextlib import contextmanager
from copy import deepcopy
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path
from .db import get_pool


def _json(value):
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, Decimal):
        return float(value)
    return value


class PostgresStore:
    postgres = True

    def risk_rows(self, as_of: date) -> dict[int, dict]:
        """Use the SQL calculation for PostgreSQL, once per request and cutoff."""
        if not hasattr(self, "_risks_by_date"):
            self._risks_by_date = {}
        if as_of not in self._risks_by_date:
            from .analytics import WEIGHTS, FACTOR_REASONS

            query = (Path(__file__).resolve().parents[2] / "database" / "analytics" / "field_risk.sql").read_text(encoding="utf-8")
            with get_pool().connection() as connection:
                rows = connection.execute(query, (as_of,)).fetchall()
            result = {}
            for row in rows:
                factors = [{"code": code, "value": _json(row[code]), "weight": weight,
                            "reason": "Нет данных" if row[code] is None else FACTOR_REASONS[code]}
                           for code, weight in WEIGHTS.items()]
                score = row["score"]
                coverage = float(row["coverage"])
                result[row["field_id"]] = {"field_id": row["field_id"], "score": score,
                    "level": "unknown" if score is None else "high" if score >= 70 else "medium" if score >= 40 else "low",
                    "coverage": coverage, "as_of": as_of.isoformat(),
                    "warning": "Недостаточно данных" if coverage < .6 else None, "factors": factors}
            self._risks_by_date[as_of] = result
        return self._risks_by_date[as_of]

    def __init__(self):
        dsn = os.environ.get("DATABASE_URL")
        if not dsn:
            raise RuntimeError("DATABASE_URL обязателен для APP_MODE=postgres")
        with get_pool().connection() as connection:
            with connection.transaction():
                connection.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
                connection.execute("SET LOCAL TIME ZONE 'UTC'")
                role = connection.execute("SELECT rolsuper FROM pg_roles WHERE rolname=current_user").fetchone()
                if role is None or role["rolsuper"]:
                    raise RuntimeError("API нельзя запускать от суперпользователя PostgreSQL")
                self.fields = self._table(connection, """
                    SELECT f.id,f.code,f.name,f.farm_id,fa.name AS farm_name,
                           f.crop_id,c.name AS crop_name,f.area_ha
                    FROM agro.fields f JOIN agro.farms fa ON fa.id=f.farm_id
                    JOIN agro.crops c ON c.id=f.crop_id""")
                self.drones = self._table(connection, "SELECT id,code,name FROM agro.drones")
                self.pilots = self._table(connection, "SELECT id,full_name FROM agro.pilots")
                self.agronomists = self._table(connection, "SELECT id,full_name FROM agro.agronomists")
                self.issue_types = self._table(connection, "SELECT id,code,name FROM agro.issue_types")
                self.flights = self._table(connection, """
                    SELECT f.id,f.code,f.field_id,d.code AS drone_code,
                           p.full_name AS pilot_name,f.started_at,f.ended_at,f.status,f.route_code
                    FROM agro.flights f JOIN agro.drones d ON d.id=f.drone_id
                    JOIN agro.pilots p ON p.id=f.pilot_id""")
                self.images = self._table(connection, """
                    SELECT id,flight_id,file_path,captured_at,archive_folder,original_name,
                           size_bytes,content_type,sha256,uploaded_at,uploaded_by FROM agro.image_records""")
                self.observations = self._table(connection, """
                    SELECT o.id,o.image_id,i.flight_id,f.field_id,o.fragment_code,
                           o.ndvi,o.area_ha,o.quality,o.control_priority
                    FROM agro.observations o JOIN agro.image_records i ON i.id=o.image_id
                    JOIN agro.flights f ON f.id=i.flight_id""")
                self.issues = self._table(connection, """
                    SELECT oi.id,oi.observation_id,f.field_id,it.code AS type,
                           oi.status,oi.resolved_at
                    FROM agro.observation_issues oi
                    JOIN agro.issue_types it ON it.id=oi.issue_type_id
                    JOIN agro.observations o ON o.id=oi.observation_id
                    JOIN agro.image_records i ON i.id=o.image_id
                    JOIN agro.flights f ON f.id=i.flight_id""")
                for issue in self.issues.values():
                    observation = self.observations[issue["observation_id"]]
                    observation.setdefault("issue_ids", []).append(issue["id"])
                    observation.setdefault("issue_types", []).append(issue["type"])
                for observation in self.observations.values():
                    observation.setdefault("issue_ids", [])
                    observation.setdefault("issue_types", [])
                self.tasks = self._table(connection, """
                    SELECT t.id,t.code,t.field_id,t.action,t.priority,t.due_date,
                           t.created_at,t.status,t.closed_on,t.closed_at,t.result,t.assignee_id,
                           a.full_name AS created_by,
                           ARRAY(SELECT ti.issue_id FROM agro.task_issues ti
                                 WHERE ti.task_id=t.id ORDER BY ti.issue_id) AS issue_ids
                    FROM agro.action_tasks t JOIN agro.agronomists a ON a.id=t.created_by""")
                self.inspections = self._table(connection, """
                    SELECT gi.id,gi.code,gi.field_id,gi.flight_id,gi.inspected_on,
                           a.full_name AS agronomist_name,gi.moisture_pct,
                           gi.assessment,gi.recommendation,gi.growth_stage
                    FROM agro.ground_inspections gi
                    JOIN agro.agronomists a ON a.id=gi.agronomist_id""")
                self.history = {task_id: [] for task_id in self.tasks}
                for row in connection.execute("""
                    SELECT h.task_id,h.old_status,h.new_status,h.changed_at,
                           h.reason,h.event_kind,u.login AS actor
                    FROM agro.task_status_history h
                    LEFT JOIN agro.users u ON u.id=h.actor_id ORDER BY h.id"""):
                    task_id = row.pop("task_id")
                    self.history.setdefault(task_id, []).append({k: _json(v) for k, v in row.items()})

    @staticmethod
    def _table(connection, query):
        return {row["id"]: {k: _json(v) for k, v in row.items()}
                for row in connection.execute(query)}

    def get(self, collection, identifier):
        item = getattr(self, collection).get(identifier)
        return deepcopy(item) if item is not None else None

    @staticmethod
    @contextmanager
    def transaction(actor_id):
        with get_pool().connection() as connection:
            connection.execute("SET LOCAL TIME ZONE 'UTC'")
            connection.execute("SELECT set_config('agro.actor_id',%s,true)", (str(actor_id),))
            yield connection

    @classmethod
    def verify(cls):
        with get_pool().connection() as connection:
            columns = connection.execute("""
                SELECT count(*) AS total FROM information_schema.columns
                WHERE table_schema='agro' AND table_name='image_records'
                  AND column_name IN ('original_name','size_bytes','content_type','sha256','uploaded_at')
            """).fetchone()["total"]
            if columns != 5:
                raise RuntimeError("Примените миграцию 007_image_upload_metadata.sql перед запуском API")
            if not connection.execute("""SELECT 1 FROM information_schema.tables
                WHERE table_schema='agro' AND table_name='image_analysis'""").fetchone():
                raise RuntimeError("Примените миграцию 008_analysis_workflow.sql перед запуском API")
            if connection.execute("SELECT agro.api_contract_version() AS version").fetchone()["version"] != 1:
                raise RuntimeError("Примените миграцию 005_api_integration.sql")
            imported = connection.execute("""
                SELECT 1 FROM agro.import_batches WHERE status='success'
                  AND (counts->'counts'->>'flights')::int=252
                  AND (counts->'counts'->>'observations')::int=1920
                  AND (counts->'counts'->>'action_tasks')::int=410
                  AND (counts->'counts'->>'ground_inspections')::int=216
                LIMIT 1
            """).fetchone()
            if imported is None:
                raise RuntimeError("Нет успешного импорта оригинального набора")
        store = cls()
        if any(current < initial for current, initial in zip(
            (len(store.flights), len(store.observations), len(store.tasks), len(store.inspections)),
            (252, 1920, 410, 216)
        )):
            raise RuntimeError("Импорт исходных данных отсутствует или контрольные количества не совпали")
        return store
