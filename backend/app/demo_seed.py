"""Small, reproducible scenario for the in-memory demo only."""

from .store import DemoStore


def seed_demo(store: DemoStore) -> None:
    """Populate a fresh store with evidence visible at the demo cutoff date."""
    store.fields[2] = {
        "id": 2, "code": "ДЕМО-02", "name": "Контрольное поле", "farm_id": 1,
        "farm_name": "Демонстрационное хозяйство", "crop_id": 1,
        "crop_name": "Пшеница", "area_ha": 8.0,
    }

    def flight(field_id: int, started_at: str, ended_at: str) -> dict:
        return store.add("flights", {
            "field_id": field_id, "drone_code": "ДЕМО-БПЛА",
            "pilot_name": "Учебный пилот", "started_at": started_at,
            "ended_at": ended_at, "status": "completed", "route_code": None,
        }, "РЕЙС")

    previous = flight(1, "2026-08-10T10:00:00Z", "2026-08-10T11:00:00Z")
    current = flight(1, "2026-08-25T10:00:00Z", "2026-08-25T11:00:00Z")
    control = flight(2, "2026-08-28T10:00:00Z", "2026-08-28T11:00:00Z")

    def observation(parent: dict, fragment: str, ndvi: float | None,
                    quality: str, issue_type: str | None = None) -> dict:
        image = store.add("images", {
            "flight_id": parent["id"], "file_path": f"demo/flight-{parent['id']}-{fragment}.tif",
            "captured_at": parent["started_at"], "archive_folder": "demo",
        })
        item = store.add("observations", {
            "image_id": image["id"], "flight_id": parent["id"],
            "field_id": parent["field_id"], "fragment_code": fragment,
            "ndvi": ndvi, "area_ha": 1.0, "quality": quality,
            "control_priority": "urgent" if issue_type else "none", "issue_types": [issue_type] if issue_type else [],
            "issue_ids": [],
        })
        if issue_type:
            issue = store.add("issues", {
                "observation_id": item["id"], "field_id": parent["field_id"],
                "type": issue_type, "status": "open",
            })
            store.observations[item["id"]]["issue_ids"] = [issue["id"]]
            item["issue_ids"] = [issue["id"]]
        return item

    observation(previous, "A1", .62, "usable")
    damaged = observation(current, "A1", .20, "usable", "water_stress")
    observation(current, "A2", None, "retake")
    observation(control, "B1", .70, "usable")

    task = store.add("tasks", {
        "field_id": 1, "issue_ids": damaged["issue_ids"],
        "action": "Проверить влажность почвы", "priority": "high",
        "due_date": "2026-08-29", "created_by": "agronomist",
        "created_at": "2026-08-26T09:00:00Z", "status": "assigned",
        "closed_on": None, "result": None, "assignee_id": None,
    }, "АП")
    store.history[task["id"]] = [{
        "old_status": None, "new_status": "assigned",
        "changed_at": task["created_at"], "actor": "agronomist", "reason": None,
    }]

    for parent, inspected_on, assessment in (
        (current, "2026-08-26", "плохо"),
        (control, "2026-08-29", "хорошо"),
    ):
        store.add("inspections", {
            "field_id": parent["field_id"], "flight_id": parent["id"],
            "inspected_on": inspected_on, "agronomist_name": "Учебный агроном",
            "moisture_pct": 18.0 if parent["id"] == current["id"] else 45.0,
            "assessment": assessment, "recommendation": "Проверить поле" if parent["id"] == current["id"] else None,
        }, "АКТ")
