from __future__ import annotations

from datetime import date

WEIGHTS = {"low_ndvi": 30, "ndvi_drop": 25, "issue_share": 20, "overdue": 15, "ground": 10}


def risk(factors: dict[str, float | None], as_of: date, field_id: int) -> dict:
    present = {name: value for name, value in factors.items() if value is not None}
    available = sum(WEIGHTS[k] for k in present)
    score = round(sum(WEIGHTS[k] * max(0, min(100, value)) for k, value in present.items()) / available) if available else None
    level = "unknown" if score is None else "high" if score >= 70 else "medium" if score >= 40 else "low"
    return {"field_id": field_id, "score": score, "level": level, "coverage": available / 100,
            "as_of": as_of.isoformat(), "warning": "Недостаточно данных" if available < 60 else None,
            "factors": [{"code": key, "value": factors.get(key), "weight": weight,
                         "reason": "Нет данных" if factors.get(key) is None else "Доступно"}
                        for key, weight in WEIGHTS.items()]}


def clamp(x: float) -> float:
    return max(0.0, min(100.0, x))


def field_risk(store, field_id: int, as_of: date) -> dict:
    flights = sorted([f for f in store.flights.values() if f["field_id"] == field_id and f["status"] == "completed"
                      and date.fromisoformat(f["started_at"][:10]) <= as_of], key=lambda f: (f["started_at"], f["id"]))
    def observations(flight):
        ids = {i["id"] for i in store.images.values() if i["flight_id"] == flight["id"]}
        return [o for o in store.observations.values() if o["image_id"] in ids and o["quality"] != "retake"]
    current = observations(flights[-1]) if flights else []
    valid = [o["ndvi"] for o in current if o["ndvi"] is not None]
    prev = observations(flights[-2]) if len(flights) > 1 else []
    prev_valid = [o["ndvi"] for o in prev if o["ndvi"] is not None]
    relevant = [t for t in store.tasks.values() if t["field_id"] == field_id and date.fromisoformat(t["created_at"][:10]) <= as_of]
    open_tasks = [t for t in relevant if t["status"] in ("assigned", "in_progress")]
    inspections = sorted([i for i in store.inspections.values() if i["field_id"] == field_id and i["inspected_on"] <= as_of.isoformat()], key=lambda i: i["inspected_on"])
    ground = None
    if inspections:
        assessment = inspections[-1]["assessment"].lower()
        ground = (100 if "водн" in assessment else 50 if "неоднород" in assessment
                  else 0 if "соответствует фазе" in assessment or "норм" in assessment else None)
    factors = {"low_ndvi": 100 * sum(v < .35 for v in valid) / len(valid) if valid else None,
               "ndvi_drop": clamp((sum(prev_valid)/len(prev_valid) - sum(valid)/len(valid)) / .2 * 100) if valid and prev_valid else None,
               "issue_share": 100 * sum(bool(o["issue_ids"]) for o in current) / len(current) if current else None,
               "overdue": 100 * sum(t["due_date"] < as_of.isoformat() for t in open_tasks) / len(open_tasks) if open_tasks else 0,
               "ground": ground}
    return risk(factors, as_of, field_id)
