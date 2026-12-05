"""Run after installing backend/requirements.txt."""
import os
from datetime import datetime, timedelta, timezone
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

os.environ.setdefault("TOKEN_SECRET", "test-secret-not-used-outside-local-tests-123456")
os.environ.setdefault("DEMO_PASSWORD_OPERATOR", "operator-test-password")
os.environ.setdefault("DEMO_PASSWORD_AGRONOMIST", "agronomist-test-password")

from fastapi.testclient import TestClient
from app.main import app


def auth(client, role):
    response = client.post("/api/v1/auth/login", json={"login": role, "password": role + "-test-password"})
    assert response.status_code == 200
    return {"Authorization": "Bearer " + response.json()["access_token"]}


def test_lifecycle_permissions_and_validation():
    with TestClient(app) as client:
        operator = auth(client, "operator")
        agronomist = auth(client, "agronomist")
        assert client.get("/api/v1/fields").status_code == 401
        flight = client.post("/api/v1/flights", headers=operator, json={
            "field_id": 1, "drone_code": "ДЕМО-БПЛА", "pilot_name": "Учебный пилот",
            "started_at": "2026-08-20T10:00:00Z", "ended_at": "2026-08-20T11:00:00Z", "status": "completed"})
        assert flight.status_code == 201, flight.text
        image = client.post(f'/api/v1/flights/{flight.json()["id"]}/images', headers=operator,
                            json={"file_path": "demo/sample.tif", "captured_at": "2026-08-20T10:30:00Z"})
        assert image.status_code == 201
        obs_data = {"image_id": image.json()["id"], "fragment_code": "A1", "ndvi": .2,
                    "quality": "usable", "issue_types": ["water_stress"]}
        assert client.post("/api/v1/observations", headers=operator, json=obs_data | {"ndvi": 1.1}).status_code == 422
        obs = client.post("/api/v1/observations", headers=operator, json=obs_data)
        assert obs.status_code == 201
        task_data = {"field_id": 1, "issue_ids": obs.json()["issue_ids"], "action": "Проверить влажность",
                     "priority": "high", "due_date": (datetime.now(timezone.utc).date() + timedelta(days=2)).isoformat()}
        assert client.post("/api/v1/tasks", headers=operator, json=task_data).status_code == 403
        task = client.post("/api/v1/tasks", headers=agronomist, json=task_data)
        assert task.status_code == 201, task.text
        url = f'/api/v1/tasks/{task.json()["id"]}/status'
        assert client.patch(url, headers=agronomist, json={"status": "closed", "result": "Осмотрено"}).status_code == 409
        assert client.patch(url, headers=agronomist, json={"status": "in_progress"}).status_code == 200
        assert client.patch(url, headers=agronomist, json={"status": "closed", "result": "Осмотрено"}).status_code == 200
        assert len(client.get(f'/api/v1/tasks/{task.json()["id"]}/history', headers=agronomist).json()) == 3
        assert client.get("/api/v1/tasks/9999", headers=agronomist).status_code == 404


def test_empty_demo_stays_empty_without_explicit_seed(monkeypatch):
    monkeypatch.delenv("DEMO_SEED", raising=False)
    with TestClient(app) as client:
        operator = auth(client, "operator")
        assert client.get("/api/v1/flights", headers=operator).json()["total"] == 0
        assert client.get("/api/v1/dashboard", headers=operator).json()["observations"] == 0


def test_issue_type_filter_on_problems_before_pagination(monkeypatch):
    monkeypatch.setenv("DEMO_SEED", "1")
    with TestClient(app) as client:
        headers = auth(client, "operator")
        all_issues = client.get("/api/v1/issues", headers=headers).json()["items"]
        selected = all_issues[0]["type"]
        expected = [item for item in all_issues if item["type"] == selected]
        response = client.get("/api/v1/issues", headers=headers,
                              params={"issue_type": selected, "limit": 1}).json()
        assert response["total"] == len(expected)
        assert response["items"] == expected[:1]
        assert client.get("/api/v1/issues", headers=headers,
                          params={"issue_type": "unknown_type"}).json()["total"] == 0


def test_seeded_demo_tells_a_complete_story(monkeypatch):
    monkeypatch.setenv("DEMO_SEED", "1")
    with TestClient(app) as client:
        operator = auth(client, "operator")
        dashboard = client.get("/api/v1/dashboard", headers=operator).json()
        assert (dashboard["fields"], dashboard["flights"], dashboard["observations"], dashboard["open_tasks"]) == (2, 3, 4, 1)
        risks = client.get("/api/v1/analytics/risks", headers=operator).json()
        assert risks["total"] == 2
        assert risks["items"][0]["field_id"] == 1
        assert risks["items"][0]["level"] == "high"
        assert risks["items"][1]["field_id"] == 2
        assert risks["items"][1]["level"] == "low"
        assert client.get("/api/v1/fields/1/ndvi-history", headers=operator).json()[1]["mean_ndvi"] == .2
        comparison = client.get("/api/v1/analytics/comparison", headers=operator).json()
        assert comparison["total"] == 2
        assert all(row["match_type"] == "explicit" for row in comparison["items"])
        rules = {item["rule"] for item in client.get("/api/v1/recommendations", headers=operator).json()["items"]}
        assert {"review_risk", "retake", "overdue"} <= rules
        assert client.get("/api/v1/tasks/1/history", headers=operator).json()[0]["new_status"] == "assigned"


def test_auth_pagination_and_duplicate_observation():
    with TestClient(app) as client:
        assert client.post("/api/v1/auth/login", json={"login": "operator", "password": "wrong"}).status_code == 401
        operator = auth(client, "operator")
        assert client.get("/api/v1/fields?limit=0", headers=operator).status_code == 422
        assert client.get("/api/v1/fields?limit=1&offset=1", headers=operator).json()["items"] == []
        flight = client.post("/api/v1/flights", headers=operator, json={
            "field_id": 1, "drone_code": "ДЕМО-БПЛА", "pilot_name": "Учебный пилот",
            "started_at": "2026-08-20T10:00:00Z", "ended_at": "2026-08-20T11:00:00Z", "status": "completed",
        })
        assert flight.status_code == 201
        image = client.post(f'/api/v1/flights/{flight.json()["id"]}/images', headers=operator,
                            json={"file_path": "demo/duplicate.tif", "captured_at": "2026-08-20T10:30:00Z"})
        assert image.status_code == 201
        assert client.post(f'/api/v1/flights/{flight.json()["id"]}/images', headers=operator,
                           json={"file_path": "demo/duplicate.tif", "captured_at": "2026-08-20T10:30:00Z"}).status_code == 409
        observation = {"image_id": image.json()["id"], "fragment_code": "A1", "ndvi": .2, "quality": "usable"}
        assert client.post("/api/v1/observations", headers=operator, json=observation).status_code == 201
        assert client.post("/api/v1/observations", headers=operator, json=observation).status_code == 409


def test_local_frontend_can_send_authorized_requests():
    with TestClient(app) as client:
        preflight = client.options("/api/v1/fields", headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization",
        })
        assert preflight.status_code == 200
        assert preflight.headers["access-control-allow-origin"] == "http://localhost:5173"
        assert "authorization" in preflight.headers["access-control-allow-headers"].lower()
        assert client.get("/api/v1/fields", headers={"Origin": "http://untrusted.example"}).headers.get(
            "access-control-allow-origin"
        ) is None
