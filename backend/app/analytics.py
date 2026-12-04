from __future__ import annotations

from datetime import date, datetime, time, timezone

WEIGHTS = {"low_ndvi": 30, "ndvi_drop": 25, "issue_share": 20, "overdue": 15, "ground": 10}
FACTOR_REASONS = {
    "low_ndvi": "Доля фрагментов последнего рейса с NDVI ниже 0.35",
    "ndvi_drop": "Падение среднего NDVI относительно предыдущего рейса (0.20 = 100 баллов)",
    "issue_share": "Доля фрагментов последнего рейса с проблемами",
    "overdue": "Доля просроченных среди открытых поручений",
    "ground": "Оценка последнего наземного обхода",
}
IMPORT_BASELINE = date(2026, 8, 31)


def task_status_as_of(store, task: dict, as_of: date) -> str | None:
    """Reconstruct known task state; imported snapshots describe the baseline, not import time."""
    history = store.history.get(task["id"], [])
    snapshot = next((h for h in history if h.get("event_kind") == "import_snapshot"), None)
    if snapshot is not None and as_of < IMPORT_BASELINE:
        return None  # The source contains no earlier status history.
    if snapshot is None and task["created_at"][:10] > as_of.isoformat():
        return None
    status = snapshot["new_status"] if snapshot is not None else ("assigned" if history else task["status"])
    cutoff = datetime.combine(as_of, time.max, tzinfo=timezone.utc)
    for event in sorted(history, key=lambda h: (h["changed_at"], h.get("id", 0))):
        if event.get("event_kind") == "import_snapshot":
            continue
        timestamp = datetime.fromisoformat(event["changed_at"].replace("Z", "+00:00"))
        if timestamp.astimezone(timezone.utc) <= cutoff:
            status = event["new_status"]
    return status


def issue_open_as_of(issue: dict, as_of: date) -> bool:
    resolved = issue.get("resolved_at")
    return not resolved or resolved[:10] > as_of.isoformat()


def risk(factors: dict[str, float | None], as_of: date, field_id: int) -> dict:
    present = {name: value for name, value in factors.items() if value is not None}
    available = sum(WEIGHTS[k] for k in present)
    score = round(sum(WEIGHTS[k] * max(0, min(100, value)) for k, value in present.items()) / available) if available else None
    level = "unknown" if score is None else "high" if score >= 70 else "medium" if score >= 40 else "low"
    return {"field_id": field_id, "score": score, "level": level, "coverage": available / 100,
            "as_of": as_of.isoformat(), "warning": "Недостаточно данных" if available < 60 else None,
            "factors": [{"code": key, "value": factors.get(key), "weight": weight,
                         "reason": "Нет данных" if factors.get(key) is None else FACTOR_REASONS[key]}
                        for key, weight in WEIGHTS.items()]}


def clamp(x: float) -> float:
    return max(0.0, min(100.0, x))


def field_risk(store, field_id: int, as_of: date) -> dict:
    if getattr(store, "postgres", False):
        return store.risk_rows(as_of)[field_id]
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
    open_tasks = [t for t in relevant if task_status_as_of(store, t, as_of) in ("assigned", "in_progress")]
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


def flight_evidence(store, flight_id: int) -> dict:
    image_ids = {image["id"] for image in store.images.values() if image["flight_id"] == flight_id}
    rows = [o for o in store.observations.values() if o["image_id"] in image_ids]
    usable = [o for o in rows if o["quality"] != "retake"]
    ndvi = [o["ndvi"] for o in usable if o["ndvi"] is not None]
    return {"mean_ndvi": round(sum(ndvi) / len(ndvi), 3) if ndvi else None,
            "valid_observations": len(ndvi),
            "issue_share": round(sum(bool(o["issue_ids"]) for o in usable) / len(usable), 3) if usable else None,
            "quality_counts": {quality: sum(o["quality"] == quality for o in rows)
                               for quality in ("usable", "cloudy", "retake")}}


def inspection_comparison(store, inspection: dict, as_of: date) -> dict:
    inspected = date.fromisoformat(inspection["inspected_on"])
    explicit = store.flights.get(inspection["flight_id"]) if inspection.get("flight_id") else None
    if explicit and explicit["started_at"][:10] > as_of.isoformat():
        explicit = None
    candidates = [flight for flight in store.flights.values()
                  if flight["field_id"] == inspection["field_id"] and flight["status"] == "completed"
                  and flight["started_at"][:10] <= as_of.isoformat()
                  and abs((date.fromisoformat(flight["started_at"][:10]) - inspected).days) <= 3]
    candidates.sort(key=lambda flight: (abs((date.fromisoformat(flight["started_at"][:10]) - inspected).days), flight["id"]))
    matched = explicit or (candidates[0] if candidates else None)
    return {"inspection_id": inspection["id"], "field_id": inspection["field_id"],
            "flight_id": matched["id"] if matched else None,
            "match_type": "explicit" if explicit else "candidate" if matched else "unmatched",
            "days_apart": abs((date.fromisoformat(matched["started_at"][:10]) - inspected).days) if matched else None,
            "moisture_pct": inspection.get("moisture_pct"), "assessment": inspection.get("assessment"),
            "flight_evidence": flight_evidence(store, matched["id"]) if matched else None}


def task_before_after(store, task: dict, as_of: date) -> dict:
    closed = date.fromisoformat(task["closed_on"])
    flights = [f for f in store.flights.values() if f["field_id"] == task["field_id"]
               and f["status"] == "completed" and f["started_at"][:10] <= as_of.isoformat()]
    before = max((f for f in flights if f["started_at"][:10] <= task["closed_on"]),
                 key=lambda f: (f["started_at"], f["id"]), default=None)
    after = min((f for f in flights if f["started_at"][:10] > task["closed_on"]),
                key=lambda f: (f["started_at"], f["id"]), default=None)
    return {"task_id": task["id"], "field_id": task["field_id"], "closed_on": task["closed_on"],
            "before_flight_id": before["id"] if before else None,
            "after_flight_id": after["id"] if after else None,
            "before_days": (closed - date.fromisoformat(before["started_at"][:10])).days if before else None,
            "after_days": (date.fromisoformat(after["started_at"][:10]) - closed).days if after else None,
            "before_evidence": flight_evidence(store, before["id"]) if before else None,
            "after_evidence": flight_evidence(store, after["id"]) if after else None}
