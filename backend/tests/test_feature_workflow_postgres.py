"""Opt-in full workflow against an isolated, disposable PostgreSQL _test database."""
import io
import hashlib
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
from psycopg.types.json import Jsonb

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


@pytest.mark.skipif(not os.getenv("UPGRADE_ADMIN_URL"),reason="needs disposable PostgreSQL _test upgrade database")
@pytest.mark.parametrize("baseline", [7, 9])
def test_upgrade_from_previous_schema_preserves_source_data(baseline):
    admin=os.environ["UPGRADE_ADMIN_URL"]
    if not conninfo_to_dict(admin)["dbname"].endswith("_test"):
        raise RuntimeError("Refusing non-test database")
    root=PROJECT/"db"/"database"
    with psycopg.connect(admin) as c:
        c.execute("DROP SCHEMA IF EXISTS staging, agro, agro_meta CASCADE")
        c.execute((root/"bootstrap.sql").read_text(encoding="utf-8"))
        c.execute("SET LOCAL ROLE agro_owner")
        c.execute("CREATE TABLE agro_meta.migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())")
        for folder in ("schema","views","roles"):
            for path in sorted((root/folder).glob("*.sql")):
                if folder=="schema" and int(path.name.split("_", 1)[0]) > baseline:
                    continue
                source=path.read_text(encoding="utf-8")
                c.execute(source)
                c.execute("INSERT INTO agro_meta.migrations(name,checksum) VALUES(%s,%s)",
                          (f"{folder}/{path.name}",hashlib.sha256(source.encode()).hexdigest()))
    raw=PROJECT/"db"/"data"/"raw"
    load(admin,raw,PROJECT/"db"/"etl"/"mapping.source.json",PROJECT/"db"/"etl"/"expected.source.json")
    with psycopg.connect(admin) as c:
        before=[c.execute(f"SELECT count(*) FROM agro.{table}").fetchone()[0]
                for table in ("flights","observations","action_tasks","ground_inspections")]
    assert before==[252,1920,410,216]
    migrate(admin)
    migrate(admin)
    with psycopg.connect(admin) as c:
        assert [c.execute(f"SELECT count(*) FROM agro.{table}").fetchone()[0]
                for table in ("flights","observations","action_tasks","ground_inspections")] == before
        assert c.execute("SELECT count(*) FROM agro.observations WHERE confirmed_by IS NOT NULL").fetchone()[0]==0
        assert c.execute("SELECT count(*) FROM agro_meta.migrations WHERE name LIKE 'schema/%.sql'").fetchone()[0]==len(list((root/'schema').glob('*.sql')))


@pytest.mark.skipif(not os.getenv("FEATURE_ADMIN_URL"),reason="needs disposable PostgreSQL _test database")
def test_full_postgres_feature_workflow(tmp_path,monkeypatch):
    admin=os.environ["FEATURE_ADMIN_URL"]
    if not conninfo_to_dict(admin)["dbname"].endswith("_test"):
        raise RuntimeError("Refusing non-test database")
    migrate(admin)
    raw=PROJECT/"db"/"data"/"raw"
    load(admin,raw,PROJECT/"db"/"etl"/"mapping.source.json",PROJECT/"db"/"etl"/"expected.source.json")
    with psycopg.connect(admin) as c:
        assert [c.execute(f"SELECT count(*) FROM agro.{table}").fetchone()[0]
                for table in ("flights","observations","action_tasks","ground_inspections")] == [252,1920,410,216]
    migrate(admin)  # checksums and repeated installation must preserve source data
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
        boundary_row=check(client.put(f"/api/v1/fields/{field_id}/boundary",headers=agronomist,
                                 json={"geometry":boundary,"source":"survey"}))
        assert boundary_row["confirmed_by"]==ag and boundary_row["updated_at"]
        bowtie={"type":"Polygon","coordinates":[[[38,54],[40,56],[40,54],[38,56],[38,54]]]}
        assert client.put(f"/api/v1/fields/{field_id}/boundary",headers=agronomist,
                          json={"geometry":bowtie,"source":"invalid"}).status_code==422
        assert client.put(f"/api/v1/fields/{field_id}/boundary",headers=agronomist,
                          json={"geometry":boundary|{"crs":{"type":"name","properties":{"name":"EPSG:3857"}}},
                                "source":"wrong-crs"}).status_code==422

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
            assert rows[0]["requested_by"]==op
            assert rows[0]["zones"][0]["source"]=="ndvi-v1" and rows[0]["zones"][0]["created_by"]==op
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
        reused=check(client.post(f'/api/v1/images/{first["id"]}/analysis',headers=operator,
            json={"red_band":1,"nir_band":2,"threshold":.35}))
        selected=check(client.get(f'/api/v1/images/{first["id"]}/analysis/{reused["id"]}',headers=operator))
        assert selected["id"]==reused["id"] and selected["threshold"]==.35
        assert selected["zones"] and selected["preview_url"]
        assert client.get(f'/api/v1/images/{png["id"]}/analysis/{reused["id"]}',headers=operator).status_code==404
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
        assert client.get(f'/api/v1/tasks/{task["id"]}/verification-sources?kind=observation',headers=agronomist).status_code==409
        check(client.patch(f'/api/v1/tasks/{task["id"]}/status',headers=agronomist,json={"status":"in_progress"}))
        check(client.patch(f'/api/v1/tasks/{task["id"]}/status',headers=agronomist,json={"status":"closed","result":"Осмотрено"}))
        assert check(client.get(f"/api/v1/issues?observation_id={obs1['id']}",headers=agronomist))["items"][0]["status"]=="open"

        today=datetime.now(timezone.utc)+timedelta(seconds=2)
        second,obs2=flight_and_analysis(today,300,.7)
        pairs=check(client.get(f"/api/v1/fields/{field_id}/image-pairs",headers=agronomist))["items"]
        selected_pairs=[p for p in pairs if p["before_image_id"]==first["id"] and p["after_image_id"]==second["id"]]
        assert len(selected_pairs)==1
        assert selected_pairs[0]["before_analysis_id"]==new_analysis["id"]
        assert check(client.get(f"/api/v1/fields/{field_id}/image-pairs?limit=1&offset=1",headers=agronomist))["items"]==[]
        comparison=check(client.post(f"/api/v1/fields/{field_id}/changes",headers=agronomist,
                                     json={"before_image_id":first["id"],"after_image_id":second["id"]}))
        assert comparison["status"]=="queued"
        result=check(client.get(f'/api/v1/fields/{field_id}/changes/{comparison["id"]}',headers=agronomist))
        assert result["status"]=="completed" and result["metrics"]["delta_ndvi"]==pytest.approx(.5)
        assert result["before_analysis_id"]==selected_pairs[0]["before_analysis_id"]
        assert result["after_analysis_id"]==selected_pairs[0]["after_analysis_id"]
        assert check(client.post(f"/api/v1/fields/{field_id}/changes",headers=agronomist,
            json={"before_image_id":first["id"],"after_image_id":second["id"]}))["id"]==comparison["id"]
        assert client.post(f'/api/v1/tasks/{task["id"]}/verifications',headers=operator,
            json={"observation_id":obs2["id"],"outcome":"improved"}).status_code==403
        history=check(client.get(f"/api/v1/fields/{field_id}/changes?limit=1",headers=operator))
        assert history["total"]==1 and history["items"][0]["id"]==comparison["id"]
        assert history["items"][0]["before_parameters"]["threshold"]==.45
        assert history["items"][0]["author"]==ag_login
        assert check(client.get(f"/api/v1/fields/{field_id}/changes?limit=1&offset=1",headers=operator))["items"]==[]
        analysis_history=check(client.get(f'/api/v1/images/{first["id"]}/analysis?limit=1&offset=1',headers=operator))
        assert analysis_history["items"][0]["status"]=="unsupported"
        assert analysis_history["items"][0]["author"]==op_login
        sources_url=f'/api/v1/tasks/{task["id"]}/verification-sources?kind=observation'
        candidates=check(client.get(sources_url,headers=agronomist))
        assert [row["id"] for row in candidates["items"]]==[obs2["id"]]
        assert client.get(sources_url,headers=operator).status_code==403
        assert check(client.get(sources_url+'&limit=1&offset=1',headers=agronomist))["items"]==[]
        choices_url=f'/api/v1/tasks/{task["id"]}/verification-comparisons?kind=observation&source_id='
        choices=check(client.get(choices_url+str(obs2["id"]),headers=agronomist))
        assert [row["id"] for row in choices["items"]]==[comparison["id"]]
        assert client.get(choices_url+str(obs1["id"]),headers=agronomist).status_code==422
        proof=check(client.post(f'/api/v1/tasks/{task["id"]}/verifications',headers=agronomist,
            json={"observation_id":obs2["id"],"comparison_id":comparison["id"],"outcome":"improved"}),201)
        assert proof["evidence_at"] and check(client.get(f'/api/v1/tasks/{task["id"]}/verifications',headers=agronomist))["total"]==1
        wrong=client.post(f'/api/v1/tasks/{task["id"]}/verifications',headers=agronomist,
            json={"observation_id":obs1["id"],"outcome":"improved"})
        assert wrong.status_code==409
        inspection=check(client.post('/api/v1/inspections',headers=agronomist,json={
            "field_id":field_id,"inspected_on":(datetime.now(timezone.utc).date()+timedelta(days=1)).isoformat(),
            "agronomist_name":agronomist_name,"assessment":"Повторный наземный осмотр"}),201)
        same_day=check(client.post('/api/v1/inspections',headers=agronomist,json={
            "field_id":field_id,"inspected_on":datetime.now(timezone.utc).date().isoformat(),
            "agronomist_name":agronomist_name,"assessment":"Осмотр в день закрытия"}),201)
        candidates=check(client.get(f'/api/v1/tasks/{task["id"]}/verification-sources?kind=inspection',headers=agronomist))
        assert [row["id"] for row in candidates["items"]]==[inspection["id"]]
        choices=check(client.get(f'/api/v1/tasks/{task["id"]}/verification-comparisons?kind=inspection&source_id={inspection["id"]}',headers=agronomist))
        assert choices["items"][0]["id"]==comparison["id"]
        assert client.get(f'/api/v1/tasks/{task["id"]}/verification-comparisons?kind=inspection&source_id={same_day["id"]}',headers=agronomist).status_code==422
        check(client.post(f'/api/v1/tasks/{task["id"]}/verifications',headers=agronomist,
            json={"inspection_id":inspection["id"],"outcome":"inconclusive"}),201)
        assert check(client.get(f'/api/v1/tasks/{task["id"]}/verifications',headers=agronomist))["total"]==2
        with psycopg.connect(admin) as c:
            foreign=c.execute("""SELECT o.id FROM agro.observations o JOIN agro.image_records i ON i.id=o.image_id
                JOIN agro.flights f ON f.id=i.flight_id WHERE f.field_id<>%s LIMIT 1""",(field_id,)).fetchone()[0]
        assert client.post(f'/api/v1/tasks/{task["id"]}/verifications',headers=agronomist,
            json={"observation_id":foreign,"outcome":"improved"}).status_code==409
        assert client.get(f'/api/v1/tasks/{task["id"]}/verification-comparisons?kind=observation&source_id={foreign}',headers=agronomist).status_code==422
        # Imported closures have only a date: candidates must start on the next UTC day.
        with psycopg.connect(admin) as c:
            legacy_id,closed_on=c.execute("SELECT id,closed_on FROM agro.action_tasks WHERE status='closed' AND closed_at IS NULL AND field_id=%s LIMIT 1",(field_id,)).fetchone()
        for kind in ("observation","inspection"):
            page=check(client.get(f'/api/v1/tasks/{legacy_id}/verification-sources?kind={kind}&limit=100',headers=agronomist))
            assert all(datetime.fromisoformat(row["evidence_at"].replace('Z','+00:00')).astimezone(timezone.utc).date()>closed_on for row in page["items"])
        field_map=check(client.get(f"/api/v1/fields/{field_id}/map",headers=operator))
        assert field_map["boundary"]["source"]=="survey"
        all_items=[]
        for offset in range(0,field_map["total"],100):
            all_items.extend(check(client.get(f"/api/v1/fields/{field_id}/map?offset={offset}",headers=operator))["items"])
        assert any(item["kind"]=="observation" and item["geometry"] for item in all_items)
        assert any(item["kind"]=="image" and item["geometry_source"]=="geotiff_transform"
                   and item["geometry_author_id"]==op for item in all_items)
        # A temporary processing failure is retriable; concurrent retries claim one execution.
        import app.analysis_jobs as jobs
        from concurrent.futures import ThreadPoolExecutor
        from threading import Barrier, Lock
        import time
        url=f'/api/v1/images/{first["id"]}/analysis'
        params={"red_band":1,"nir_band":2,"threshold":.55}
        def temporary_failure(*args,**kwargs):
            raise OSError("temporary preview failure in isolated test")
        with monkeypatch.context() as patch:
            patch.setattr(jobs,"_preview",temporary_failure)
            failed=check(client.post(url,headers=operator,json=params))
        detail_url=f'/api/v1/images/{first["id"]}/analysis/{failed["id"]}'
        assert check(client.get(detail_url,headers=operator))["status"]=="failed"
        assert client.post(url,headers=agronomist,json=params).status_code==403
        calls=[]
        lock=Lock()
        preview=jobs._preview
        def counted_preview(*args,**kwargs):
            with lock: calls.append(args[1])
            time.sleep(.1)
            return preview(*args,**kwargs)
        barrier=Barrier(2)
        def retry():
            barrier.wait(timeout=10)
            return check(client.post(url,headers=operator,json=params))
        with monkeypatch.context() as patch:
            patch.setattr(jobs,"_preview",counted_preview)
            with ThreadPoolExecutor(max_workers=2) as executor:
                retried=list(executor.map(lambda _:retry(),range(2)))
        assert all(row["id"]==failed["id"] for row in retried)
        assert calls==[failed["id"]]
        repaired=check(client.get(detail_url,headers=operator))
        assert repaired["status"]=="completed" and repaired["error_code"] is None
        assert repaired["preview_url"] and repaired["zones"]
        assert check(client.post(url,headers=operator,json=params))["id"]==failed["id"]
        assert check(client.post(f'/api/v1/images/{png["id"]}/analysis',headers=operator,
            json={"red_band":1,"nir_band":2,"threshold":.35}))["status"]=="unsupported"
        # Comparison uses the latest completed source analysis, so this is a new pair of analyses.
        compare_url=f'/api/v1/fields/{field_id}/changes'
        compare_params={"before_image_id":first["id"],"after_image_id":second["id"]}
        with monkeypatch.context() as patch:
            patch.setattr(jobs,"compare",temporary_failure)
            failed_cmp=check(client.post(compare_url,headers=agronomist,json=compare_params))
        compare_detail=f'{compare_url}/{failed_cmp["id"]}'
        assert check(client.get(compare_detail,headers=agronomist))["status"]=="failed"
        assert client.post(compare_url,headers=operator,json=compare_params).status_code==403
        retried_cmp=check(client.post(compare_url,headers=agronomist,json=compare_params))
        assert retried_cmp["id"]==failed_cmp["id"] and retried_cmp["status"]=="queued"
        repaired_cmp=check(client.get(compare_detail,headers=agronomist))
        assert repaired_cmp["status"]=="completed" and repaired_cmp["reason"] is None
        # Already completed results and confirmed observations remain intact.
        assert check(client.get(f'/api/v1/fields/{field_id}/changes/{comparison["id"]}',headers=agronomist))["status"]=="completed"
        with psycopg.connect(admin) as c:
            assert c.execute("SELECT 1 FROM agro.observations WHERE id=%s AND zone_id=%s",(obs1["id"],obs1["zone_id"])).fetchone()
            assert c.execute("SELECT 1 FROM agro.audit_log WHERE object_table='image_analysis' AND object_id=%s AND actor_id=%s",(failed["id"],op)).fetchone()
        with psycopg.connect(admin) as c:
            original=c.execute("SELECT sha256 FROM agro.image_records WHERE id=%s",(first["id"],)).fetchone()[0]
            stuck=c.execute("""INSERT INTO agro.image_analysis(image_id,field_id,sha256,algorithm_version,
                parameters_hash,red_band,nir_band,threshold,status) VALUES(%s,%s,%s,'ndvi-v1',%s,1,2,.2,'processing') RETURNING id""",
                (first["id"],field_id,original,secrets.token_hex(32))).fetchone()[0]
        recover_jobs()
        with psycopg.connect(admin) as c:
            assert c.execute("SELECT status FROM agro.image_analysis WHERE id=%s",(stuck,)).fetchone()[0]=="completed"
            footprint=c.execute("SELECT source,created_by,updated_at FROM agro.image_footprints WHERE image_id=%s",(first["id"],)).fetchone()
            assert footprint[0]=="geotiff_transform" and footprint[1]==op and footprint[2]
            zone=c.execute("SELECT source,created_by,created_at FROM agro.analysis_zones WHERE id=%s",(obs1["zone_id"],)).fetchone()
            assert zone[0]=="ndvi-v1" and zone[1]==op and zone[2]
            assert c.execute("SELECT confirmed_by FROM agro.observations WHERE id=%s",(obs1["id"],)).fetchone()[0]==op
            assert c.execute("SELECT requested_by FROM agro.image_comparisons WHERE id=%s",(comparison["id"],)).fetchone()[0]==ag
            for table,identifier,actor in (("field_boundaries",field_id,ag),("image_analysis",new_analysis["id"],op),
                                            ("analysis_zones",obs1["zone_id"],op),("image_footprints",first["id"],op),
                                            ("image_comparisons",comparison["id"],ag),("task_verifications",proof["id"],ag)):
                assert c.execute("SELECT 1 FROM agro.audit_log WHERE object_table=%s AND object_id=%s AND actor_id=%s LIMIT 1",
                                 (table,identifier,actor)).fetchone(),table
            with pytest.raises(psycopg.errors.CheckViolation):
                with c.transaction():
                    c.execute("UPDATE agro.field_boundaries SET geometry=%s WHERE field_id=%s",
                              (Jsonb({"type":"Point","coordinates":[39,55]}),field_id))
            with pytest.raises(psycopg.errors.CheckViolation):
                with c.transaction():
                    c.execute("UPDATE agro.field_boundaries SET geometry=%s WHERE field_id=%s",
                              (Jsonb({}),field_id))
            with pytest.raises(psycopg.errors.CheckViolation):
                with c.transaction():
                    c.execute("UPDATE agro.analysis_zones SET geometry=%s WHERE id=%s",
                              (Jsonb({"type":"Point","coordinates":[39,55]}),obs1["zone_id"]))
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                with c.transaction():
                    c.execute("SET LOCAL ROLE agro_operator")
                    c.execute("UPDATE agro.field_boundaries SET source='unauthorized' WHERE field_id=%s",(field_id,))
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                with c.transaction():
                    c.execute("SET LOCAL ROLE agro_agronomist")
                    c.execute("DELETE FROM agro.task_verifications WHERE id=%s",(proof["id"],))
            assert c.execute("SELECT count(*) FROM agro.field_boundaries WHERE field_id=%s",(field_id,)).fetchone()[0]==1
    migrate(admin)
    close_pool()
