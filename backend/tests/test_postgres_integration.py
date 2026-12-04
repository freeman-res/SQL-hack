"""Opt-in tests against imported PostgreSQL, using only tracked new records.

Set PG_INTEGRATION_ALLOW_WRITES=1 and the DSNs/passwords described in the handoff.
No original flight, observation, task or inspection is edited or deleted.
"""
import os
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import secrets
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import psycopg
from psycopg import sql
import pytest
import httpx
from fastapi.testclient import TestClient

from app.main import app
from app.pg_store import PostgresStore

pytestmark = pytest.mark.skipif(os.getenv('PG_INTEGRATION_ALLOW_WRITES') != '1', reason='Explicit PostgreSQL integration opt-in required')

@pytest.fixture(scope='module')
def pg_api():
    config = pytest.MonkeyPatch()
    config.setenv('APP_MODE', 'postgres')
    config.setenv('DATABASE_URL', os.environ['PG_INTEGRATION_SERVICE_DSN'])
    config.setenv('TOKEN_SECRET', secrets.token_urlsafe(48))
    admin = os.environ['PG_INTEGRATION_ADMIN_DSN']
    with psycopg.connect(admin) as conn:
        sample = conn.execute('SELECT field_id,drone_code,pilot_name FROM agro.v_observation_context ORDER BY observation_id LIMIT 1').fetchone()
        other = conn.execute('SELECT id FROM agro.fields WHERE id<>%s ORDER BY id LIMIT 1',(sample[0],)).fetchone()[0]
        issue_code = conn.execute('SELECT code FROM agro.issue_types ORDER BY id LIMIT 1').fetchone()[0]
        agronomist = conn.execute('SELECT full_name FROM agro.agronomists ORDER BY id LIMIT 1').fetchone()[0]
    try:
        with (httpx.Client(base_url=os.environ['PG_INTEGRATION_BASE_URL'],timeout=30,trust_env=False) if os.getenv('PG_INTEGRATION_BASE_URL') else TestClient(app, raise_server_exceptions=False)) as client:
            headers={}
            for role in ('operator','agronomist'):
                response=client.post('/api/v1/auth/login',json={'login':'api_'+role,'password':os.environ['PG_INTEGRATION_'+role.upper()+'_PASSWORD']})
                assert response.status_code==200, 'Cannot authenticate integration account'
                headers[role]={'Authorization':'Bearer '+response.json()['access_token']}
            yield SimpleNamespace(client=client,headers=headers,admin=admin,sample=sample,other=other,issue_code=issue_code,agronomist=agronomist)
    finally:
        config.undo()

@pytest.fixture
def api(pg_api):
    tracked={t:[] for t in ('flights','image_records','observations','observation_issues','action_tasks','ground_inspections')}
    def post(path,payload,role='operator',status=201):
        res=pg_api.client.post('/api/v1'+path,json=payload,headers=pg_api.headers[role])
        if res.status_code==201:
            body=res.json()
            table= ('image_records' if path.endswith('/images') else {'/flights':'flights','/observations':'observations','/tasks':'action_tasks','/inspections':'ground_inspections'}[path])
            tracked[table].append(body['id'])
            if table=='observations': tracked['observation_issues'].extend(body['issue_ids'])
        assert res.status_code==status, f'{path}: expected {status}, got {res.status_code}'
        return res
    def flight(status='completed'):
        start=datetime.now(timezone.utc)-timedelta(hours=2)
        return post('/flights',{'field_id':pg_api.sample[0],'drone_code':pg_api.sample[1],'pilot_name':pg_api.sample[2],
            'started_at':start.isoformat(),'ended_at':(start+timedelta(hours=1)).isoformat() if status=='completed' else None,'status':status}).json()
    def observation():
        f=flight()
        im=post(f'/flights/{f["id"]}/images',{'file_path':'api-integration/'+secrets.token_hex(12)+'.tif','captured_at':f['started_at']}).json()
        o=post('/observations',{'image_id':im['id'],'fragment_code':'API-test','ndvi':-0.064,'quality':'usable','issue_types':[pg_api.issue_code]}).json()
        return f,im,o
    def task():
        f,im,o=observation()
        data={'field_id':f['field_id'],'issue_ids':o['issue_ids'],'action':'API integration verification','priority':'high','due_date':(datetime.now(timezone.utc).date()+timedelta(days=2)).isoformat()}
        t=post('/tasks',data,'agronomist').json()
        return f,im,o,t
    ctx=SimpleNamespace(**vars(pg_api),post=post,flight=flight,observation=observation,task=task,tracked=tracked)
    try:
        yield ctx
    finally:
        # Cleanup only IDs returned by successful test POSTs, never by a range or source code.
        with psycopg.connect(pg_api.admin) as conn:
            tids=tracked['action_tasks']
            conn.execute('DELETE FROM agro.task_status_history WHERE task_id=ANY(%s)',(tids,))
            conn.execute('DELETE FROM agro.task_issues WHERE task_id=ANY(%s)',(tids,))
            for table,ids in tracked.items():
                conn.execute('DELETE FROM agro.audit_log WHERE object_table=%s AND object_id=ANY(%s)',(table,ids))
            for table in ('action_tasks','ground_inspections','observation_issues','observations','image_records','flights'):
                conn.execute(sql.SQL('DELETE FROM agro.{} WHERE id=ANY(%s)').format(sql.Identifier(table)),(tracked[table],))
            # DELETE audits are produced during cleanup if the audited table has such a trigger.
            for table,ids in tracked.items():
                conn.execute('DELETE FROM agro.audit_log WHERE object_table=%s AND object_id=ANY(%s)',(table,ids))

def test_health_and_real_counts(api):
    assert api.client.get('/health').json()['mode']=='postgres'
    expected={'fields':18,'flights':252,'observations':1920,'tasks':410,'inspections':216,'drones':9}
    for entity,n in expected.items():
        r=api.client.get('/api/v1/'+entity,headers=api.headers['operator'])
        assert r.status_code==200
        assert r.json()['total']==n
    d=api.client.get('/api/v1/dashboard?as_of=2026-08-31',headers=api.headers['operator']).json()
    assert (d['fields'],d['flights'],d['observations'],d['completed_flights'],d['cancelled_flights'],d['open_tasks'])==(18,252,1920,240,12,214)
    with psycopg.connect(os.environ['PG_INTEGRATION_SERVICE_DSN']) as c:
        assert c.execute('SELECT current_user,rolsuper FROM pg_roles WHERE rolname=current_user').fetchone()==('agro_api_service',False)


def test_real_upload_metadata_and_dated_workflow(api, monkeypatch, tmp_path):
    """Opt-in acceptance on an isolated copy of the imported source database."""
    monkeypatch.setenv('IMAGE_UPLOAD_DIR', str(tmp_path))
    flight=api.flight()
    content=b'\x89PNG\r\n\x1a\nacceptance image bytes'
    upload=api.client.post(f'/api/v1/flights/{flight["id"]}/images/upload',
        headers=api.headers['operator'], data={'captured_at':flight['started_at']},
        files={'file':('field.png',content,'image/png')})
    assert upload.status_code==201, upload.text
    image=upload.json()
    api.tracked['image_records'].append(image['id'])
    assert image['original_name']=='field.png' and image['size_bytes']==len(content)
    assert len(image['sha256'])==64 and image['uploaded_at']
    assert api.client.get(image['download_url'],headers=api.headers['operator']).content==content
    with psycopg.connect(api.admin) as connection:
        row=connection.execute('''SELECT original_name,size_bytes,content_type,sha256
            FROM agro.image_records WHERE id=%s''',(image['id'],)).fetchone()
        assert row==('field.png',len(content),'image/png',image['sha256'])
    assert api.client.get(f'/api/v1/flights/{flight["id"]}',headers=api.headers['operator']).json()['images'][0]['original_name']=='field.png'
    observation=api.post('/observations',{'image_id':image['id'],'fragment_code':'API-upload-test',
        'ndvi':0.2,'quality':'usable','issue_types':[api.issue_code]}).json()
    task=api.post('/tasks',{'field_id':flight['field_id'],'issue_ids':observation['issue_ids'],
        'action':'Inspect uploaded image','priority':'normal',
        'due_date':(datetime.now(timezone.utc).date()+timedelta(days=2)).isoformat()},'agronomist').json()
    task_url=f'/api/v1/tasks/{task["id"]}/status'
    assert api.client.patch(task_url,headers=api.headers['agronomist'],json={'status':'in_progress'}).status_code==200
    assert api.client.patch(task_url,headers=api.headers['agronomist'],json={'status':'closed','result':'Checked'}).status_code==200
    assert len(api.client.get(f'/api/v1/tasks/{task["id"]}/history',headers=api.headers['agronomist']).json())>=2
    before=(datetime.fromisoformat(flight['started_at']).date()-timedelta(days=1)).isoformat()
    current=datetime.now(timezone.utc).date().isoformat()
    earlier=api.client.get('/api/v1/dashboard',params={'as_of':before},headers=api.headers['operator']).json()
    present=api.client.get('/api/v1/dashboard',params={'as_of':current},headers=api.headers['operator']).json()
    assert present['flights']>earlier['flights'] and present['observations']>earlier['observations']
    assert api.client.get('/api/v1/recommendations',params={'as_of':current},headers=api.headers['operator']).status_code==200

def test_authentication_and_roles(api):
    assert api.client.get('/api/v1/fields').status_code==401
    assert api.client.post('/api/v1/auth/login',json={'login':'api_operator','password':secrets.token_urlsafe(12)}).status_code==401
    assert api.client.get('/api/v1/fields',headers={'Authorization':'Bearer invalid'}).status_code==401
    assert api.client.get('/api/v1/auth/me',headers=api.headers['operator']).json()['roles']==['operator']
    _,_,_,t=api.task()
    assert api.client.patch(f'/api/v1/tasks/{t["id"]}/status',headers=api.headers['operator'],json={'status':'in_progress'}).status_code==403
    f=api.flight()
    api.post('/flights',{k:v for k,v in f.items() if k not in ('id','code')},'agronomist',403)

def test_lists_pagination_and_analytics(api):
    one=api.client.get('/api/v1/flights?limit=1&offset=0',headers=api.headers['operator']).json()
    two=api.client.get('/api/v1/flights?limit=1&offset=1',headers=api.headers['operator']).json()
    assert one['items'][0]['id']!=two['items'][0]['id'] and one['total']==two['total']==252
    assert api.client.get('/api/v1/flights?limit=101',headers=api.headers['operator']).status_code==422
    for path in ('analytics/risks','analytics/comparison','recommendations',f'fields/{api.sample[0]}/ndvi-history',f'fields/{api.sample[0]}/timeline'):
        assert api.client.get('/api/v1/'+path,headers=api.headers['operator']).status_code==200

def test_lifecycle_separate_resolution_and_audit(api):
    f,im,o,t=api.task()
    url=f'/api/v1/tasks/{t["id"]}/status'
    assert api.client.patch(url,headers=api.headers['agronomist'],json={'status':'closed','result':'checked'}).status_code==409
    assert api.client.patch(url,headers=api.headers['agronomist'],json={'status':'in_progress'}).status_code==200
    assert api.client.patch(url,headers=api.headers['agronomist'],json={'status':'closed'}).status_code==422
    assert api.client.patch(url,headers=api.headers['agronomist'],json={'status':'closed','result':'checked'}).status_code==200
    history=api.client.get(f'/api/v1/tasks/{t["id"]}/history',headers=api.headers['agronomist']).json()
    assert [h['new_status'] for h in history]==['assigned','in_progress','closed']
    assert all(h['actor']=='api_agronomist' for h in history)
    with psycopg.connect(api.admin) as c:
        assert c.execute('SELECT status FROM agro.observation_issues WHERE id=%s',(o['issue_ids'][0],)).fetchone()[0]=='open'
    issue_url=f'/api/v1/issues/{o["issue_ids"][0]}/resolve'
    assert api.client.patch(issue_url,headers=api.headers['operator']).status_code==403
    assert api.client.patch(issue_url,headers=api.headers['agronomist']).json()['status']=='resolved'
    with psycopg.connect(api.admin) as c:
        for table,ident,login in [('flights',f['id'],'api_operator'),('image_records',im['id'],'api_operator'),('observations',o['id'],'api_operator'),('action_tasks',t['id'],'api_agronomist')]:
            assert c.execute("SELECT count(*) FROM agro.audit_log a JOIN agro.users u ON u.id=a.actor_id WHERE a.object_table=%s AND a.object_id=%s AND u.login=%s AND a.db_user='agro_api_service'",(table,ident,login)).fetchone()[0]>=1

def test_repeated_status_and_resolve_conflict(api):
    _,_,o,t=api.task()
    url=f'/api/v1/tasks/{t["id"]}/status'
    assert api.client.patch(url,headers=api.headers['agronomist'],json={'status':'in_progress'}).status_code==200
    assert api.client.patch(url,headers=api.headers['agronomist'],json={'status':'in_progress'}).status_code==409
    issue=f'/api/v1/issues/{o["issue_ids"][0]}/resolve'
    assert api.client.patch(issue,headers=api.headers['agronomist']).status_code==200
    assert api.client.patch(issue,headers=api.headers['agronomist']).status_code==409

def test_unknown_entities_and_duplicate_image(api):
    assert api.client.get('/api/v1/tasks/9223372036854775807',headers=api.headers['operator']).status_code==404
    f,im,o=api.observation()
    api.post(f'/flights/{f["id"]}/images',{'file_path':im['file_path'],'captured_at':f['started_at']},status=409)
    api.post('/observations',{'image_id':im['id'],'fragment_code':o['fragment_code'],'quality':'usable'},status=409)
    api.post('/observations',{'image_id':9223372036854775807,'fragment_code':'absent','quality':'usable'},status=404)
    assert api.client.patch('/api/v1/issues/9223372036854775807/resolve',headers=api.headers['agronomist']).status_code==404

def test_validation_before_database(api):
    start=datetime.now(timezone.utc).isoformat()
    payload={'field_id':api.sample[0],'drone_code':api.sample[1],'pilot_name':api.sample[2],'started_at':start,'ended_at':start,'status':'completed'}
    api.post('/flights',payload,status=422)
    _,im,_=api.observation()
    api.post('/observations',{'image_id':im['id'],'fragment_code':'test','quality':'usable','ndvi':1.2},status=422)
    api.post('/observations',{'image_id':im['id'],'fragment_code':'   ','quality':'usable'},status=422)
    api.post('/observations',{'image_id':im['id'],'fragment_code':'unknown','quality':'usable','issue_types':['unknown_type']},status=422)

def test_cancelled_flight_has_no_images(api):
    f=api.flight('cancelled')
    api.post(f'/flights/{f["id"]}/images',{'file_path':'invalid-'+secrets.token_hex(8),'captured_at':f['started_at']},status=409)

def test_task_invalid_basis_and_rollback(api):
    f,_,o=api.observation()
    data={'field_id':f['field_id'],'issue_ids':o['issue_ids'],'action':'test','due_date':(datetime.now(timezone.utc).date()+timedelta(days=1)).isoformat()}
    api.post('/tasks',data,'operator',403)
    api.post('/tasks',data|{'field_id':api.other},'agronomist',409)
    api.post('/tasks',data|{'issue_ids':o['issue_ids']+[9223372036854775807]},'agronomist',404)
    api.post('/tasks',data|{'issue_ids':o['issue_ids']*2},'agronomist',409)
    api.post('/tasks',data|{'due_date':'2020-01-01'},'agronomist',422)
    api.post('/tasks',data|{'action':'   '},'agronomist',422)
    with psycopg.connect(api.admin) as c:
        assert c.execute('SELECT count(*) FROM agro.action_tasks').fetchone()[0]==410

def test_inspection_and_mismatched_field(api):
    f=api.flight()
    data={'field_id':f['field_id'],'flight_id':f['id'],'inspected_on':datetime.now(timezone.utc).date().isoformat(),'agronomist_name':api.agronomist,'moisture_pct':35,'assessment':'Проверка API'}
    api.post('/inspections',data,'operator',403)
    api.post('/inspections',data|{'field_id':api.other},'agronomist',409)
    api.post('/inspections',data|{'moisture_pct':101},'agronomist',422)
    item=api.post('/inspections',data,'agronomist').json()
    with psycopg.connect(api.admin) as c:
        assert c.execute("SELECT count(*) FROM agro.audit_log WHERE object_table='ground_inspections' AND object_id=%s",(item['id'],)).fetchone()[0]==1

def test_live_postgres_reads_not_cached_demo(api):
    f=api.flight()
    with psycopg.connect(api.admin) as c:
        c.execute("UPDATE agro.flights SET route_code='database-proof' WHERE id=%s",(f['id'],))
    assert api.client.get(f'/api/v1/flights/{f["id"]}',headers=api.headers['operator']).json()['route_code']=='database-proof'
    historical=api.client.get('/api/v1/dashboard?as_of=2026-08-31',headers=api.headers['operator']).json()
    assert historical['flights']==252

def test_revoked_account_invalidates_token(api):
    with psycopg.connect(api.admin) as c: c.execute("UPDATE agro.users SET active=false WHERE login='api_operator'")
    try:
        assert api.client.get('/api/v1/auth/me',headers=api.headers['operator']).status_code==401
    finally:
        with psycopg.connect(api.admin) as c: c.execute("UPDATE agro.users SET active=true WHERE login='api_operator'")

def test_database_outage_is_json_503(api,monkeypatch):
    if os.getenv('PG_INTEGRATION_BASE_URL'):
        pytest.skip('Outage injection is checked in-process, not against an external server')
    monkeypatch.setenv('DATABASE_URL','host=127.0.0.1 port=1 dbname=unavailable connect_timeout=1')
    assert api.client.get('/health').status_code==503
    r=api.client.get('/api/v1/fields',headers=api.headers['operator'])
    assert r.status_code==503
    assert r.json()['code']=='database_unavailable'
    assert api.client.get('/api/v1/fields').status_code==401

def test_history_import_snapshot(api):
    with psycopg.connect(api.admin) as c:
        rows=c.execute('SELECT old_status,event_kind,actor_id FROM agro.task_status_history').fetchall()
    assert len(rows)==410
    assert all(r==(None,'import_snapshot',None) for r in rows)


def test_function_rollback_includes_history_and_audit(api):
    f,_,o=api.observation()
    with psycopg.connect(api.admin) as c:
        actor=c.execute("SELECT id FROM agro.users WHERE login='api_agronomist'").fetchone()[0]
        before=c.execute('SELECT (SELECT count(*) FROM agro.action_tasks),(SELECT count(*) FROM agro.task_status_history),(SELECT count(*) FROM agro.audit_log)').fetchone()
    with pytest.raises(psycopg.errors.CheckViolation):
        with PostgresStore.transaction(actor) as c:
            c.execute("SELECT agro.create_task(%s,%s,%s::bigint[],'Wrong field','normal',CURRENT_DATE+2)",(actor,api.other,o['issue_ids']))
    with psycopg.connect(api.admin) as c:
        after=c.execute('SELECT (SELECT count(*) FROM agro.action_tasks),(SELECT count(*) FROM agro.task_status_history),(SELECT count(*) FROM agro.audit_log)').fetchone()
    assert before==after


def test_resolved_basis_rechecked_inside_transaction(api):
    f,_,o=api.observation()
    assert api.client.patch(f'/api/v1/issues/{o["issue_ids"][0]}/resolve',headers=api.headers['agronomist']).status_code==200
    with psycopg.connect(api.admin) as c:
        actor=c.execute("SELECT id FROM agro.users WHERE login='api_agronomist'").fetchone()[0]
    with pytest.raises(psycopg.errors.CheckViolation):
        with PostgresStore.transaction(actor) as c:
            c.execute("SELECT agro.create_task(%s,%s,%s::bigint[],'Resolved basis','normal',CURRENT_DATE+2)",(actor,f['field_id'],o['issue_ids']))


def test_concurrent_transition_has_one_event(api):
    from concurrent.futures import ThreadPoolExecutor
    _,_,_,t=api.task()
    def change():
        return api.client.patch(f'/api/v1/tasks/{t["id"]}/status',headers=api.headers['agronomist'],json={'status':'in_progress'}).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        results=list(pool.map(lambda _:change(),range(2)))
    assert sorted(results)==[200,409]
    history=api.client.get(f'/api/v1/tasks/{t["id"]}/history',headers=api.headers['agronomist']).json()
    assert [h['new_status'] for h in history]==['assigned','in_progress']


def test_historical_recommendations_exclude_future_issue(api):
    _,_,o=api.observation()
    result=api.client.get('/api/v1/recommendations?as_of=2026-08-31&limit=100&offset=0',headers=api.headers['operator']).json()
    rows=result['items']
    for offset in range(100,result['total'],100):
        rows+=api.client.get(f'/api/v1/recommendations?as_of=2026-08-31&limit=100&offset={offset}',headers=api.headers['operator']).json()['items']
    assert not any(r['rule']=='issue_without_task' and o['issue_ids'][0] in r['evidence_ids'] for r in rows)


def test_comparison_paginates_all_inspections(api):
    rows=[]
    for offset in (0,100,200):
        result=api.client.get(f'/api/v1/analytics/comparison?as_of=2026-08-31&offset={offset}',headers=api.headers['operator']).json()
        rows+=result['items']
    assert len({r['inspection_id'] for r in rows})==216
    assert sum(r['match_type']=='explicit' for r in rows)==119


def test_form_reference_data_and_linked_issues(api):
    refs = api.client.get('/api/v1/reference-data', headers=api.headers['operator'])
    assert refs.status_code == 200
    assert {name: len(rows) for name, rows in refs.json().items()} == {
        'fields': 18, 'drones': 9, 'pilots': 7, 'agronomists': 6, 'issue_types': 5}
    f, im, o, t = api.task()
    issues = api.client.get(f'/api/v1/tasks/{t["id"]}/issues', headers=api.headers['agronomist']).json()
    assert {row['id'] for row in issues['items']} == set(o['issue_ids'])
    rows = api.client.get(f'/api/v1/images?flight_id={f["id"]}', headers=api.headers['operator']).json()['items']
    assert [row['id'] for row in rows] == [im['id']]
    rows = api.client.get(f'/api/v1/issues?observation_id={o["id"]}&status=open', headers=api.headers['operator']).json()['items']
    assert {row['id'] for row in rows} == set(o['issue_ids'])
    assert api.client.get('/api/v1/drones?limit=2&offset=8', headers=api.headers['operator']).json()['total'] == 9
