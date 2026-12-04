"""Evidence-backed suggestions. A recommendation never performs a write."""
from __future__ import annotations

from datetime import date

from .analytics import field_risk, issue_open_as_of, task_status_as_of


def build_recommendations(store, as_of: date) -> list[dict]:
    rows: list[dict] = []
    seen: set[tuple[int, str, int]] = set()

    def add(field_id: int, rule: str, evidence_id: int, reason: str, action: str) -> None:
        key = (field_id, rule, evidence_id)
        if key in seen:
            return
        seen.add(key)
        rows.append({"field_id": field_id, "rule": rule, "reason": reason,
                     "evidence_ids": [evidence_id] if evidence_id else [],
                     "action": action, "requires_confirmation": True})

    cutoff = as_of.isoformat()
    for field_id in sorted(store.fields):
        flights = [f for f in store.flights.values() if f["field_id"] == field_id
                   and f["status"] == "completed" and f["started_at"][:10] <= cutoff]
        latest = max(flights, key=lambda f: (f["started_at"], f["id"])) if flights else None
        score = field_risk(store, field_id, as_of)
        if score["score"] is not None and score["score"] >= 70:
            add(field_id, "review_risk", latest["id"] if latest else 0,
                "Высокий рейтинг риска с указанными факторами", "Проверить поле и подтвердить мероприятие")
        if latest and (as_of - date.fromisoformat(latest["started_at"][:10])).days > 30:
            add(field_id, "stale_flight", latest["id"], "Более 30 дней без завершённого рейса",
                "Запланировать новое обследование")

        visible = [o for o in store.observations.values() if o["field_id"] == field_id
                   and store.flights[o["flight_id"]]["started_at"][:10] <= cutoff]
        for observation in visible:
            if observation["quality"] == "retake":
                add(field_id, "retake", observation["id"], "Фрагмент требует пересъёмки",
                    "Повторить съёмку фрагмента")
        tasks = [t for t in store.tasks.values() if t["field_id"] == field_id
                 and task_status_as_of(store, t, as_of) in ("assigned", "in_progress")]
        for task in tasks:
            if task["due_date"] < cutoff:
                add(field_id, "overdue", task["id"], "Срок поручения прошёл",
                    "Проверить срок и исполнение")

        for issue in store.issues.values():
            if issue["field_id"] != field_id or not issue_open_as_of(issue, as_of):
                continue
            observation = store.observations[issue["observation_id"]]
            if store.flights[observation["flight_id"]]["started_at"][:10] > cutoff:
                continue
            if not any(issue["id"] in t["issue_ids"] for t in tasks):
                add(field_id, "issue_without_task", issue["id"],
                    "Открытая проблема без активного поручения", "Предложить специалисту создать поручение")
            if observation["ndvi"] is not None and observation["ndvi"] < .35 and issue["type"] == "water_stress":
                add(field_id, "water_stress", issue["id"], "Низкий NDVI и признаки водного стресса",
                    "Измерить влажность почвы")
            if issue["type"] == "leaf_damage":
                add(field_id, "leaf_damage", issue["id"], "Признаки повреждения листьев",
                    "Осмотреть растения на поле")
    return rows
