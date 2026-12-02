"""Temporary demo adapter. Replace at integration with transactional PostgreSQL repositories.

Data lives only in this process; this is not a database implementation.
"""
from copy import deepcopy
from datetime import datetime, timezone
from threading import RLock


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


class DemoStore:
    def __init__(self):
        self.lock = RLock()
        self.fields = {1: {"id": 1, "code": "ДЕМО-01", "name": "Учебное поле", "farm_id": 1,
                           "farm_name": "Демонстрационное хозяйство", "crop_id": 1, "crop_name": "Пшеница", "area_ha": 10.0}}
        self.drones = {1: {"id": 1, "code": "ДЕМО-БПЛА", "name": "Учебный дрон"}}
        self.pilots = {1: {"id": 1, "full_name": "Учебный пилот"}}
        self.agronomists = {1: {"id": 1, "full_name": "Учебный агроном"}}
        self.issue_types = {i: {"id": i, "code": code, "name": name} for i, (code, name) in enumerate([
            ("water_stress", "Водный стресс"), ("vegetation_heterogeneity", "Неоднородность растительности"),
            ("leaf_damage", "Подозрение на поражение листьев"), ("cover_degradation", "Очаг деградации покрова"), ("local_lodging", "Локальное полегание")], 1)}
        self.flights = {}
        self.images = {}
        self.observations = {}
        self.issues = {}
        self.tasks = {}
        self.inspections = {}
        self.history = {}

    def add(self, collection: str, values: dict, prefix: str | None = None) -> dict:
        with self.lock:
            target = getattr(self, collection)
            identifier = max(target, default=0) + 1
            item = deepcopy(values) | {"id": identifier}
            if prefix:
                item["code"] = f"{prefix}-{identifier:05d}"
            target[identifier] = item
            return deepcopy(item)

    def get(self, collection: str, identifier: int):
        item = getattr(self, collection).get(identifier)
        return deepcopy(item) if item else None
