"""Opt-in full workflow against an isolated, disposable PostgreSQL _test database."""
import io
import os
import secrets
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict, make_conninfo

PROJECT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(PROJECT/"backend"))
sys.path.insert(0,str(PROJECT/"db"))
from app.main import app
from app.db import close_pool
from app.analysis_jobs import recover_jobs
from app.pg_auth import hash_password
from db.scripts.migrate import migrate
from etl.load import load
from test_raster_analysis import make_raster


@pytest.mark.skipif(not os.getenv("FEATURE_ADMIN_URL"),reason="needs disposable PostgreSQL _test database")
def test_full_postgres_feature_workflow(tmp_path,monkeypatch):
    admin=os.environ["FEATURE_ADMIN_URL"]
    if not conninfo_to_dict(admin)["dbname"].endswith("_test"):
        raise RuntimeError("Refusing non-test database")
    migrate(admin)
    raw=PROJECT/"db"/"data"/"raw"
    load(admin,raw,PROJECT/"db"/"etl"/"mapping.source.json",PROJECT/"db"/"etl"/"expected.source.json")
    suffix=secrets.token_hex(4)
    service="feature_api_"+suffix
    password="feature-test-"+suffix
    op_login="feature_operator_"+suffix
    ag_login="feature_agronomist_"+suffix
    with psycopg.connect(admin) as c:
        c.execute(sql.SQL("CREATE ROLE {} LOGIN PASSWORD {}").format(sql.Identifier(service),sql.Literal(password)))
        c.execute(sql.SQL("GRANT agro_admin TO {}").format(sql.Identifier(service)))
        field_id,field_code=c.execute("SELECT id,code FROM agro.fields ORDER BY id LIMIT 1").fetchone()
        drone=c.execute("SELECT code FROM agro.drones LIMIT 1").fetchone()[0]
        pilot=c.execute("SELECT full_name FROM agro.pilots LIMIT 1").fetchone()[0]
        agronomist_id,agronomist_name=c.execute("SELECT id,full_name FROM agro.agronomists LIMIT 1").fetchone()
        op=c.execute("INSERT INTO agro.users(login,password_hash) VALUES(%s,%s) RETURNING id",
                     (op_login,hash_password(password))).fetchone()[0]
        ag=c.execute("INSERT INTO agro.users(login,password_hash,agronomist_id) VALUES(%s,%s,%s) RETURNING id",
                     (ag_login,hash_password(password),agronomist_id)).fetchone()[0]
        c.execute("INSERT INTO agro.user_roles SELECT %s,id FROM agro.roles WHERE code='operator'",(op,))
        c.execute("INSERT INTO agro.user_roles SELECT %s,id FROM agro.roles WHERE code='agronomist'",(ag,))
    dsn=make_conninfo(admin,user=service,password=password)
    monkeypatch.setenv("DATABASE_URL",dsn)
    monkeypatch.setenv("APP_MODE","postgres")
    monkeypatch.setenv("TOKEN_SECRET","feature-workflow-test-secret-1234567890")
    monkeypatch.setenv("IMAGE_UPLOAD_DIR",str(tmp_path/"uploads"))

    def check(response,status=200):
        assert response.status_code==status,(response.status_code,response.text)
        return response.json()

    with TestClient(app) as client:
        def auth(login):
            token=check(client.post("/api/v1/auth/login",json={"login":login,"password":password}))
            return {"Authorization":"Bearer "+token["access_token"]}
        operator,agronomist=auth(op_login),auth(ag_login)
        check(client.get(f"/api/v1/fields/{field_id}/map",headers=operator))
        boundary={"type":"Polygon","coordinates":[[[38,54],[40,54],[40,56],[38,56],[38,54]]]}
        assert client.put(f"/api/v1/fields/{field_id}/boundary",headers=operator,json={"geometry":boundary,"source":"survey"}).status_code==403
        check(client.put(f"/api/v1/fields/{field_id}/boundary",headers=agronomist,
                         json={"geometry":boundary,"source":"survey"}))
        bowtie={"type":"Polygon","coordinates":[[[38,54],[40,56],[40,54],[38,56],[38,54]]]}
        assert client.put(f"/api/v1/fields/{field_id}/boundary",headers=agronomist,
                          json={"geometry":bowtie,"source":"invalid"}).status_code==422

        def flight_and_analysis(day,nir,threshold):
            start=day-timedelta(minutes=2)
            flight=check(client.post("/api/v1/flights",headers=operator,json={"field_id":field_id,
                "drone_code":drone,"pilot_name":pilot,"started_at":start.isoformat(),
                "ended_at":(day+timedelta(seconds=4)).isoformat(),"status":"completed"}),201)
            path=tmp_path/("image_"+str(nir)+".tif")
            make_raster(path,nir=nir)
            image=check(client.post(f'/api/v1/flights/{flight["id"]}/images/upload',headers=operator,
                data={"captured_at":day.isoformat()},files={"file":(path.name,path.read_bytes(),"image/tiff")}),201)
            url=f'/api/v1/images/{image["id"]}/analysis'
            params={"red_band":1,"nir_band":2,"threshold":threshold}
            initial=check(client.post(url,headers=operator,json=params))
            assert initial["status"]=="queued"
            assert check(client.post(url,headers=operator,json=params))["id"]==initial["id"]
            rows=check(client.get(url,headers=operator))["items"]
            assert rows[0]["status"]=="completed" and rows[0]["zones"]
            preview=client.get(rows[0]["preview_url"],headers=operator)
            assert preview.status_code==200 and preview.headers["content-type"]=="image/png"
            confirmed=check(client.post("/api/v1/observations/from-analysis",headers=operator,json={
                "analysis_id":initial["id"],"zone_id":rows[0]["zones"][0]["id"],
                "fragment_code":"API-ZONE-"+str(nir),"issue_types":["water_stress"]}),201)
            assert client.post("/api/v1/observations/from-analysis",headers=operator,json={
                "analysis_id":initial["id"],"zone_id":rows[0]["zones"][0]["id"],
                "fragment_code":"DUP","issue_types":["water_stress"]}).status_code==409
            return image,confirmed

        yesterday=datetime.now(timezone.utc)-timedelta(days=1)
        first,obs1=flight_and_analysis(yesterday,100,.35)
        from PIL import Image
        rgb=io.BytesIO()
        Image.new("RGB",(8,8),(20,120,40)).save(rgb,"PNG")
        png=check(client.post(f'/api/v1/flights/{first["flight_id"]}/images/upload',headers=operator,
            data={"captured_at":yesterday.isoformat()},files={"file":("ordinary.png",rgb.getvalue(),"image/png")}),201)
        unsupported_rgb=check(client.post(f'/api/v1/images/{png["id"]}/analysis',headers=operator,
            json={"red_band":1,"nir_band":2,"threshold":.35}))
        assert unsupported_rgb["status"]=="unsupported" and unsupported_rgb["error_code"]=="red_nir_geotiff_required"
        reversed_analysis=check(client.post(f'/api/v1/images/{first["id"]}/analysis',headers=operator,
            json={"red_band":2,"nir_band":1,"threshold":0.35}))
        unsupported=check(client.get(f'/api/v1/images/{first["id"]}/analysis',headers=operator))["items"]
        assert next(row for row in unsupported if row["id"]==reversed_analysis["id"])["status"]=="unsupported"
        new_analysis=check(client.post(f'/api/v1/images/{first["id"]}/analysis',headers=operator,
            json={"red_band":1,"nir_band":2,"threshold":.45}))
        new_zone=check(client.get(f'/api/v1/images/{first["id"]}/analysis',headers=operator))["items"][0]["zones"][0]["id"]
        collision=client.post('/api/v1/observations/from-analysis',headers=operator,json={
            "analysis_id":new_analysis["id"],"zone_id":new_zone,"fragment_code":"API-ZONE-100",
            "issue_types":["water_stress"]})
        assert collision.status_code==409
        with psycopg.connect(admin) as c:
            assert c.execute("SELECT count(*) FROM agro.observations WHERE zone_id=%s",(new_zone,)).fetchone()[0]==0
        with psycopg.connect(admin) as c:
            issue_id=c.execute("SELECT id FROM agro.observation_issues WHERE observation_id=%s",(obs1["id"],)).fetchone()[0]
        suggestion=check(client.get(f"/api/v1/issues/{issue_id}/task-suggestion",headers=agronomist))
        assert suggestion["suggestion"]["requires_confirmation"]
        task=check(client.post("/api/v1/tasks",headers=agronomist,json={"field_id":field_id,
            "issue_ids":[issue_id],"action":"Осмотреть участок","priority":"high",
            "due_date":(datetime.now(timezone.utc).date()+timedelta(days=2)).isoformat()}),201)
        assert check(client.get(f"/api/v1/issues/{issue_id}/task-suggestion",headers=agronomist))["active_task_id"]==task["id"]
        check(client.patch(f'/api/v1/tasks/{task["id"]}/status',headers=agronomist,json={"status":"in_progress"}))
        check(client.patch(f'/api/v1/tasks/{task["id"]}/status',headers=agronomist,json={"status":"closed","result":"Осмотрено"}))
        assert check(client.get(f"/api/v1/issues?observation_id={obs1['id']}",headers=agronomist))["items"][0]["status"]=="open"

        today=datetime.now(timezone.utc)+timedelta(seconds=2)
        second,obs2=flight_and_analysis(today,300,.7)
        pairs=check(client.get(f"/api/v1/fields/{field_id}/image-pairs",headers=agronomist))["items"]
        assert any(p["before_image_id"]==first["id"] and p["after_image_id"]==second["id"] for p in pairs)
        comparison=check(client.post(f"/api/v1/fields/{field_id}/changes",headers=agronomist,
                                     json={"before_image_id":first["id"],"after_image_id":second["id"]}))
        assert comparison["status"]=="queued"
        result=check(client.get(f'/api/v1/fields/{field_id}/changes/{comparison["id"]}',headers=agronomist))
        assert result["status"]=="completed" and result["metrics"]["delta_ndvi"]==pytest.approx(.5)
        assert check(client.post(f"/api/v1/fields/{field_id}/changes",headers=agronomist,
            json={"before_image_id":first["id"],"after_image_id":second["id"]}))["id"]==comparison["id"]
        assert client.post(f'/api/v1/tasks/{task["id"]}/verifications',headers=operator,
            json={"observation_id":obs2["id"],"outcome":"improved"}).status_code==403
        proof=check(client.post(f'/api/v1/tasks/{task["id"]}/verifications',headers=agronomist,
            json={"observation_id":obs2["id"],"comparison_id":comparison["id"],"outcome":"improved"}),201)
        assert proof["evidence_at"] and check(client.get(f'/api/v1/tasks/{task["id"]}/verifications',headers=agronomist))["total"]==1
        wrong=client.post(f'/api/v1/tasks/{task["id"]}/verifications',headers=agronomist,
            json={"observation_id":obs1["id"],"outcome":"improved"})
        assert wrong.status_code==409
        inspection=check(client.post('/api/v1/inspections',headers=agronomist,json={
            "field_id":field_id,"inspected_on":(datetime.now(timezone.utc).date()+timedelta(days=1)).isoformat(),
            "agronomist_name":agronomist_name,"assessment":"Повторный наземный осмотр"}),201)
        check(client.post(f'/api/v1/tasks/{task["id"]}/verifications',headers=agronomist,
            json={"inspection_id":inspection["id"],"outcome":"inconclusive"}),201)
        assert check(client.get(f'/api/v1/tasks/{task["id"]}/verifications',headers=agronomist))["total"]==2
        with psycopg.connect(admin) as c:
            foreign=c.execute("""SELECT o.id FROM agro.observations o JOIN agro.image_records i ON i.id=o.image_id
                JOIN agro.flights f ON f.id=i.flight_id WHERE f.field_id<>%s LIMIT 1""",(field_id,)).fetchone()[0]
        assert client.post(f'/api/v1/tasks/{task["id"]}/verifications',headers=agronomist,
            json={"observation_id":foreign,"outcome":"improved"}).status_code==409
        field_map=check(client.get(f"/api/v1/fields/{field_id}/map",headers=operator))
        assert field_map["boundary"]["source"]=="survey"
        all_items=[]
        for offset in range(0,field_map["total"],100):
            all_items.extend(check(client.get(f"/api/v1/fields/{field_id}/map?offset={offset}",headers=operator))["items"])
        assert any(item["kind"]=="observation" and item["geometry"] for item in all_items)
        with psycopg.connect(admin) as c:
            original=c.execute("SELECT sha256 FROM agro.image_records WHERE id=%s",(first["id"],)).fetchone()[0]
            stuck=c.execute("""INSERT INTO agro.image_analysis(image_id,field_id,sha256,algorithm_version,
                parameters_hash,red_band,nir_band,threshold,status) VALUES(%s,%s,%s,'ndvi-v1',%s,1,2,.2,'processing') RETURNING id""",
                (first["id"],field_id,original,secrets.token_hex(32))).fetchone()[0]
        recover_jobs()
        with psycopg.connect(admin) as c:
            assert c.execute("SELECT status FROM agro.image_analysis WHERE id=%s",(stuck,)).fetchone()[0]=="completed"
    close_pool()
