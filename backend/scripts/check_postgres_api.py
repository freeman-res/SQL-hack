"""Read-only PostgreSQL smoke check, in-process or against a running API.

Passwords are prompted with getpass or supplied through API_PASSWORD, never CLI args.
"""
import argparse
import getpass
import os
import sys
from contextlib import contextmanager
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

@contextmanager
def api_client(base_url):
    if base_url:
        import httpx
        with httpx.Client(base_url=base_url, timeout=30) as client:
            yield client
    else:
        if os.getenv('APP_MODE') != 'postgres':
            raise SystemExit('Set APP_MODE=postgres first')
        from fastapi.testclient import TestClient
        from app.main import app
        with TestClient(app) as client:
            yield client

def check(client,login,password):
    health=client.get('/health')
    assert health.status_code==200, f'/health: HTTP {health.status_code}'
    assert health.json()['mode']=='postgres', 'API is not in PostgreSQL mode'
    response=client.post('/api/v1/auth/login',json={'login':login,'password':password})
    assert response.status_code==200, 'Login failed'
    headers={'Authorization':'Bearer '+response.json()['access_token']}
    for path in ('/api/v1/auth/me','/api/v1/fields','/api/v1/flights','/api/v1/observations',
                 '/api/v1/tasks','/api/v1/inspections','/api/v1/drones',
                 '/api/v1/dashboard?as_of=2026-08-31','/api/v1/analytics/risks?as_of=2026-08-31'):
        result=client.get(path,headers=headers)
        assert result.status_code==200, f'{path}: HTTP {result.status_code}'
        print(path,'OK')
    dashboard=client.get('/api/v1/dashboard?as_of=2026-08-31',headers=headers).json()
    assert (dashboard['fields'],dashboard['flights'],dashboard['observations'])==(18,252,1920)
    print('PostgreSQL dashboard counts OK: 18 fields, 252 flights, 1920 observations')

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--base-url',help='Running API, e.g. http://127.0.0.1:8000')
    parser.add_argument('--login',default=os.getenv('API_LOGIN'))
    args=parser.parse_args()
    login=args.login or input('API login: ').strip()
    password=os.getenv('API_PASSWORD') or getpass.getpass('API password: ')
    with api_client(args.base_url) as client:
        check(client,login,password)

if __name__=='__main__': main()
