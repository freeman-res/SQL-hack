"""Malformed nesting must produce client errors before any database connection."""
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from app.main import app
from app.security import current_user
from app.features import _boundary


@pytest.mark.parametrize("coordinates",[
    None, {}, [], [None], [42], ["abcd"], [[1,2,3,1]],
    [[[0,0],[1,0],[1,1],None]],
    [[[False,0],[1,0],[1,1],[False,0]]],
    [[[0,0],[1,0],[1,1],[0,1]]],
    [[[0,0],[200,0],[1,1],[0,0]]],
    [[[0,0],[1,0],[1,1],[0,0]]] * 33,
    [[[0,0]] * 5001],
    [[[0,0],[1,1],[1,0],[0,1],[0,0]]],
])
def test_invalid_boundary_is_422_without_database(monkeypatch,coordinates):
    monkeypatch.setenv("APP_MODE","postgres")
    previous=app.dependency_overrides.copy()
    app.dependency_overrides[current_user]=lambda:{"uid":1,"role":"agronomist"}
    try:
        # No lifespan: validation must reject this request without connecting to PostgreSQL.
        client=TestClient(app,raise_server_exceptions=False)
        response=client.put('/api/v1/fields/1/boundary',json={
            "geometry":{"type":"Polygon","coordinates":coordinates},"source":"survey"})
        assert response.status_code==422,response.text
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(previous)
        client.close()


def test_valid_boundary_preserves_hole():
    result=_boundary({"type":"Polygon","coordinates":[
        [[0,0],[3,0],[3,3],[0,3],[0,0]],
        [[1,1],[1,2],[2,2],[2,1],[1,1]],
    ]})
    assert result["type"]=="Polygon" and len(result["coordinates"])==2
