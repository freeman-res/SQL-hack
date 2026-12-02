"""Regressions found in the final archive review."""
import sys
from pathlib import Path
from datetime import datetime
import pytest
from pydantic import ValidationError
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.main import app
from app.schemas import ObservationCreate
from fastapi.testclient import TestClient


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv('APP_MODE', 'demo')
    monkeypatch.setenv('TOKEN_SECRET', 'test-only-secret-for-review-regressions-12345')
    monkeypatch.setenv('DEMO_PASSWORD_OPERATOR', 'Тестовый пароль')
    monkeypatch.setenv('DEMO_SEED', '1')
    with TestClient(app) as c:
        response = c.post('/api/v1/auth/login', json={'login': 'operator', 'password': 'Тестовый пароль'})
        assert response.status_code == 200
        c.headers['Authorization'] = 'Bearer ' + response.json()['access_token']
        yield c


def test_unicode_demo_password(client):
    assert client.get('/api/v1/auth/me').status_code == 200
    assert client.post('/api/v1/auth/login', json={'login': 'operator', 'password': 'неверный'}).status_code == 401


def test_future_task_is_not_recommended(client):
    item = next(iter(app.state.store.tasks.values()))
    item['created_at'] = '2026-09-10T00:00:00Z'
    item['due_date'] = '2026-08-01'
    rows = client.get('/api/v1/recommendations?as_of=2026-08-31').json()['items']
    assert not any(row['rule'] == 'overdue' and item['id'] in row['evidence_ids'] for row in rows)


def test_timezone_boundary_uses_utc_in_demo(client):
    response = client.post('/api/v1/flights', json={
        'field_id': 1, 'drone_code': 'ДЕМО-БПЛА', 'pilot_name': 'Пилот',
        'started_at': '2026-09-01T01:00:00+03:00',
        'ended_at': '2026-09-01T02:00:00+03:00', 'status': 'completed'})
    assert response.status_code == 201
    row = response.json()
    assert datetime.fromisoformat(row['started_at']).isoformat() == '2026-08-31T22:00:00+00:00'
    rows = client.get('/api/v1/fields/1/ndvi-history?as_of=2026-08-31').json()
    assert row['id'] in {r['flight_id'] for r in rows}


def test_nonfinite_area_is_rejected():
    with pytest.raises(ValidationError):
        ObservationCreate(image_id=1, fragment_code='A', quality='usable', area_ha=float('inf'))


def test_form_lookups_and_filtered_issue_image_lists(client):
    references = client.get('/api/v1/reference-data')
    assert references.status_code == 200
    assert set(references.json()) == {'fields', 'drones', 'pilots', 'agronomists', 'issue_types'}
    assert references.json()['pilots'][0]['full_name'] == 'Учебный пилот'
    task = client.get('/api/v1/tasks/1').json()
    issues = client.get('/api/v1/tasks/1/issues').json()['items']
    assert {row['id'] for row in issues} == set(task['issue_ids'])
    assert client.get('/api/v1/tasks/99999/issues').status_code == 404
    observation_id = issues[0]['observation_id']
    assert all(row['observation_id'] == observation_id for row in client.get(f'/api/v1/issues?observation_id={observation_id}').json()['items'])
    assert client.get('/api/v1/issues?status=resolved').json()['total'] == 0
    rows = client.get('/api/v1/images?flight_id=1').json()['items']
    assert rows and all(row['flight_id'] == 1 for row in rows)
    client.headers.pop('Authorization')
    for path in ['/reference-data', '/issues', '/images', '/tasks/1/issues']:
        assert client.get('/api/v1' + path).status_code == 401


def test_drone_pagination(client):
    response = client.get('/api/v1/drones?limit=1&offset=1').json()
    assert response['total'] == 1 and response['items'] == []
    assert (response['limit'], response['offset']) == (1, 1)
