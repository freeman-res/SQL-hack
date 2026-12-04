"""The UI contract for real image uploads and paginated server-side filters."""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault("TOKEN_SECRET", "test-secret-not-used-outside-local-tests-123456")
os.environ.setdefault("DEMO_PASSWORD_OPERATOR", "operator-test-password")

from fastapi.testclient import TestClient
from app.main import app


def test_upload_download_validation_and_legacy_image(monkeypatch, tmp_path):
    monkeypatch.setenv("IMAGE_UPLOAD_DIR", str(tmp_path))
    monkeypatch.delenv("DEMO_SEED", raising=False)
    with TestClient(app) as client:
        token = client.post("/api/v1/auth/login", json={"login": "operator", "password": "operator-test-password"}).json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}
        flight = client.post("/api/v1/flights", headers=headers, json={
            "field_id": 1, "drone_code": "ДЕМО-БПЛА", "pilot_name": "Учебный пилот",
            "started_at": "2026-08-20T10:00:00Z", "ended_at": "2026-08-20T11:00:00Z", "status": "completed"
        }).json()
        url = f'/api/v1/flights/{flight["id"]}/images/upload'
        data = {"captured_at": "2026-08-20T10:30:00Z"}
        content = b"\x89PNG\r\n\x1a\nminimal test content"
        assert client.post(url, data=data, files={"file": ("test.png", content, "image/png")}).status_code == 401
        assert client.post(url, headers=headers, data=data,
                           files={"file": ("test.png", b"wrong bytes", "image/png")}).status_code == 415
        assert not list(tmp_path.rglob("*.png"))
        monkeypatch.setattr("app.main.MAX_IMAGE_BYTES", 8)
        too_large = client.post(url, headers=headers, data=data,
                                files={"file": ("test.png", content, "image/png")})
        assert too_large.status_code == 413
        assert not list(tmp_path.rglob("*.png"))
        monkeypatch.setattr("app.main.MAX_IMAGE_BYTES", 25 * 1024 * 1024)
        result = client.post(url, headers=headers, data=data, files={"file": ("test.png", content, "image/png")})
        assert result.status_code == 201, result.text
        image = result.json()
        assert image["size_bytes"] == len(content)
        assert image["download_url"] == f'/api/v1/images/{image["id"]}/file'
        assert client.get(image["download_url"]).status_code == 401
        assert client.get(image["download_url"], headers=headers).content == content
        assert client.post(url, headers=headers, data=data,
                           files={"file": ("again.png", content, "image/png")}).status_code == 409
        assert client.get(f'/api/v1/flights/{flight["id"]}', headers=headers).json()["images"][0]["download_url"] == image["download_url"]
        assert client.get(f'/api/v1/flights/{flight["id"]}', headers=headers).json()["images"][0]["observation_count"] == 0
        legacy = client.post(f'/api/v1/flights/{flight["id"]}/images', headers=headers,
                             json={"file_path": "archive/old.tif", "captured_at": "2026-08-20T10:30:00Z"})
        assert legacy.status_code == 201
        assert client.get(f'/api/v1/images/{legacy.json()["id"]}/file', headers=headers).status_code == 404
        assert client.delete(f'/api/v1/images/{legacy.json()["id"]}', headers=headers).json() == {
            "deleted": True, "image_id": legacy.json()["id"], "file_removed": False}
        second = client.post(url, headers=headers, data=data,
                             files={"file": ("other.png", content + b"another", "image/png")}).json()
        second_path = tmp_path / str(flight["id"]) / Path(second["file_path"]).name
        assert second_path.is_file()
        assert client.delete(f'/api/v1/images/{second["id"]}').status_code == 401
        deleted = client.delete(f'/api/v1/images/{second["id"]}', headers=headers)
        assert deleted.status_code == 200 and deleted.json()["file_removed"] is True
        assert not second_path.exists()
        assert client.delete(f'/api/v1/images/{second["id"]}', headers=headers).status_code == 404
        observation = client.post('/api/v1/observations', headers=headers,
                                  json={"image_id": image["id"], "fragment_code": "A1", "quality": "usable"})
        assert observation.status_code == 201
        assert client.get(f'/api/v1/flights/{flight["id"]}', headers=headers).json()["images"][0]["observation_count"] == 1
        blocked = client.delete(f'/api/v1/images/{image["id"]}', headers=headers)
        assert blocked.status_code == 409 and blocked.json()["code"] == "image_has_observations"
        assert client.get(image["download_url"], headers=headers).content == content


def test_recommendation_filters_and_task_sort_before_pagination(monkeypatch):
    monkeypatch.setenv("DEMO_SEED", "1")
    with TestClient(app) as client:
        token = client.post("/api/v1/auth/login", json={"login": "operator", "password": "operator-test-password"}).json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}
        all_rows = client.get("/api/v1/recommendations", headers=headers).json()["items"]
        row = all_rows[0]
        filtered = client.get("/api/v1/recommendations", headers=headers,
                              params={"field_id": row["field_id"], "rule": row["rule"], "limit": 1})
        assert filtered.status_code == 200
        assert filtered.json()["total"] == sum(r["field_id"] == row["field_id"] and r["rule"] == row["rule"] for r in all_rows)
        assert client.get("/api/v1/recommendations?rule=invalid", headers=headers).status_code == 422
        tasks = client.get("/api/v1/tasks", headers=headers, params={"sort_by": "due_date", "sort_order": "desc"}).json()
        page1 = client.get("/api/v1/tasks", headers=headers,
                           params={"sort_by": "due_date", "sort_order": "desc", "limit": 1}).json()
        assert tasks["items"][0]["id"] == page1["items"][0]["id"]
        assert [t["due_date"] for t in tasks["items"]] == sorted((t["due_date"] for t in tasks["items"]), reverse=True)
        assert client.get("/api/v1/tasks?due_from=2026-09-10&due_to=2026-09-01", headers=headers).status_code == 422


def test_comparison_and_fragment_search_filter_before_pagination(monkeypatch):
    monkeypatch.setenv("DEMO_SEED", "1")
    with TestClient(app) as client:
        token = client.post("/api/v1/auth/login", json={"login": "operator", "password": "operator-test-password"}).json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}
        fields = client.get('/api/v1/fields', headers=headers).json()['items']
        for field in fields:
            result = client.get('/api/v1/analytics/comparison', headers=headers,
                                params={'field_query': field['name'].lower(), 'limit': 1}).json()
            assert result['total'] > 0
            assert all(row['field_id'] == field['id'] for row in result['items'])
        rows = client.get('/api/v1/analytics/comparison', headers=headers,
                          params={'match_type': 'explicit', 'field_id': fields[0]['id'], 'limit': 1}).json()
        assert rows['total'] >= 1 and rows['items'][0]['match_type'] == 'explicit'
        assert client.get('/api/v1/analytics/comparison?match_type=wrong', headers=headers).status_code == 422
        fragment = client.get('/api/v1/observations', headers=headers).json()['items'][0]
        found = client.get('/api/v1/observations', headers=headers,
                           params={'q': fragment['fragment_code'], 'quality': fragment['quality'], 'limit': 1}).json()
        assert found['total'] >= 1 and found['items'][0]['fragment_code'] == fragment['fragment_code']
        by_field = client.get('/api/v1/observations', headers=headers,
                              params={'q': fields[0]['name'], 'field_id': fields[0]['id']}).json()
        assert by_field['total'] > 0
        assert all(row['field_id'] == fields[0]['id'] for row in by_field['items'])
